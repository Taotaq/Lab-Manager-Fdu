"""First-sheet XLSX transfer, validation and styled literal-cell exports."""
from io import BytesIO
from collections import Counter
from hashlib import sha256
from zipfile import ZipFile
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.comments import Comment
from scans import PROPS, properties
from ledger import FIELDS, UNITS, clean, normalize, require, SCALE
from datetime import date, datetime
from decimal import Decimal
import json, re

def text(value):
    if isinstance(value,date):
        return value.strftime('%Y-%m-%d')
    if isinstance(value,float):
        return format(Decimal(str(value)),'f')
    return str(value if value is not None else '').strip()

def canonical(v):
    return re.sub(r'[\s*＊]','',text(v)).lower()

ALIAS={canonical(v):k for k,v in FIELDS.items()}
ALIAS.update({canonical(v):k for k,v in PROPS.items()})
ALIAS.update({'名称':'name','中文名':'name','试剂名':'name','cas':'cas','cas编号':'cas','存放房间':'room','房间号':'room',
              '规格数值':'cap','标称规格':'cap','实际余量':'amount','剩余量':'amount','当前余量':'amount','层数':'floor',
              '试剂柜':'cabinet','柜子编号':'cabinet','品牌':'brand','编号':'id','纯度/等级':'grade','有效期至':'exp'})

def validate_entry(entry,ids,keys,counts):
    raw=entry['raw']
    b=normalize(raw)
    properties(raw)
    key=None
    if not b['id']:
        digest=sha256(json.dumps(b,sort_keys=True).encode()).hexdigest()
        counts[digest]+=1
        key=digest+':'+str(counts[digest])
    if b['id'] in ids or key in keys:
        entry['duplicate']=True
        entry['error']='瓶号已存在或在表中重复' if b['id'] else '无瓶号记录与已导入行相同'
    else:
        if b['id']:
            ids.add(b['id'])
        entry.update(item=b,key=key)

def smart_grid(content):
    """Read cell literals and retain source row numbers. Never evaluate formulas."""
    try:
        with ZipFile(BytesIO(content)) as z:
            require(len(z.infolist())<500 and sum(f.file_size for f in z.infolist())<=32*1024**2,'工作簿解压后过大')
        wb=load_workbook(BytesIO(content),read_only=True,data_only=False,keep_links=False)
        try:
            ws=wb.worksheets[0]
            require((ws.max_column or 0)<=60 and (ws.max_row or 0)<=2020,'请检查行数和列数')
            rows=[]
            for n,cells in enumerate(ws.iter_rows(max_col=61,max_row=2021),1):
                if not any(c.value is not None for c in cells):
                    continue
                require(n<=2020 and cells[60].value is None,'最多 2,000 行数据、60 列')
                values=[text(c.value) for c in cells[:60]]
                rows.append(dict(row=n,values=values,invalid=any(c.data_type in ('f','e') for c in cells)))
            width=max((i+1 for r in rows for i,v in enumerate(r['values']) if v),default=0)
            for r in rows:
                r['values']=r['values'][:width]
            return rows
        finally:
            wb.close()
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError('无法读取文件，请使用未加密的 .xlsx 工作簿') from exc

def smart_preview(items,conn):
    require(isinstance(items,list) and 0<len(items)<=2000,'请检查数据行数')
    ids={r[0].upper() for r in conn.execute('SELECT id FROM bottles')}
    keys={r[0] for r in conn.execute('SELECT fingerprint FROM bottles WHERE fingerprint IS NOT NULL')}
    counts=Counter()
    rows=[]
    for r in items:
        require(isinstance(r,dict) and isinstance(r.get('row'),int) and isinstance(r.get('raw'),dict),'行格式错误')
        raw=r['raw']
        require(all(isinstance(v,str) or k=='invalid' and isinstance(v,bool) for k,v in raw.items()),'单元格格式错误')
        entry=dict(row=r['row'],raw=raw,error='',duplicate=False)
        try:
            require(not raw.get('invalid'),'请检查公式、单位、瓶数或借出状态')
            validate_entry(entry,ids,keys,counts)
        except ValueError as exc:
            entry['error']=str(exc)
        rows.append(entry)
    return rows

def parse(content,conn):
    try:
        with ZipFile(BytesIO(content)) as z:
            require(len(z.infolist())<500 and sum(f.file_size for f in z.infolist())<=32*1024**2,'工作簿解压后过大')
        wb=load_workbook(BytesIO(content),read_only=True,data_only=False,keep_links=False)
        ws=wb.worksheets[0]
        require((ws.max_column or 0)<=60 and (ws.max_row or 0)<=2001,'请将首张表限制在 2000 行数据、60 列内')
        grid=ws.iter_rows(max_col=60,max_row=2002)
        heads=[canonical(c.value) for c in next(grid)]
        mapping={i:ALIAS[h] for i,h in enumerate(heads) if h in ALIAS}
        require(len(mapping)==len(set(mapping.values())),'首行存在重复表头，请使用下载的模板')
        required=['name','cap','unit','room','cabinet','floor']
        missing=[FIELDS[k] for k in required if k not in mapping.values()]
        require(not missing,'首张表缺少列：'+'、'.join(missing))
        ids={r[0].upper() for r in conn.execute('SELECT id FROM bottles')}
        keys={r[0] for r in conn.execute('SELECT fingerprint FROM bottles WHERE fingerprint IS NOT NULL')}
        counts=Counter()
        rows=[]
        for idx,row in enumerate(grid,2):
            if not any(c.value is not None for c in row):
                continue
            require(idx<=2001,'每次最多 2000 行')
            raw={key:text(row[i].value)[:500] for i,key in mapping.items()}
            entry={'row':idx,'raw':raw,'error':'','duplicate':False}
            try:
                require(not any(c.data_type in ('f','e') for c in row),'存在公式或错误单元格，请先粘贴为值')
                for i,h in enumerate(heads):
                    if h in ('数量','瓶数','库存瓶数') and text(row[i].value) not in ('','1'):
                        raise ValueError('一行只登记一瓶，请拆分汇总数量')
                    if h in ('借用人','归档') and text(row[i].value) not in ('','否'):
                        raise ValueError('请先核对借出或归档状态，不能直接入库')
                    if h=='状态' and text(row[i].value) in ('借出中','已归档','归档'):
                        raise ValueError('请先核对借出或归档状态')
                validate_entry(entry,ids,keys,counts)
            except ValueError as exc:
                entry['error']=str(exc)
            rows.append(entry)
        wb.close()
        require(rows,'首张工作表没有数据行')
        return rows
    except (ValueError,):
        raise
    except Exception as exc:
        raise ValueError('无法读取工作簿，请使用未加密的 .xlsx 模板') from exc

def workbook(title,headers,rows,template=False):
    wb=Workbook()
    ws=wb.active
    ws.title=title
    ws.freeze_panes='B2'
    ws.sheet_view.showGridLines=False
    ws.row_dimensions[1].height=29
    for ri,values in enumerate([headers]+rows,1):
        for ci,v in enumerate(values,1):
            if isinstance(v,str):
                v=re.sub(r'[\x00-\x08\x0b-\x1f]','',v)
            c=ws.cell(ri,ci,v)
            if isinstance(v,str):
                c.data_type='s'
            if ri==1:
                c.font=Font(name='微软雅黑',size=11,bold=True,color='FFFFFF')
                c.fill=PatternFill('solid',fgColor='133C89')
                c.alignment=Alignment(vertical='center')
                ws.column_dimensions[get_column_letter(ci)].width=30 if v in ('备注','说明','错误原因','试剂名称','英文名') else 21
            elif ri%2==0:
                c.fill=PatternFill('solid',fgColor='EFF5FF')
    ws.auto_filter.ref=ws.dimensions
    if template:
        for k in ['name','cap','unit','room','cabinet','floor']:
            ws.cell(1,list(FIELDS).index(k)+1).comment=Comment('必填。每行一瓶，规格只填数值。','Lab Manager Fdu')
        dv=DataValidation(type='list',formula1='"'+','.join(UNITS)+'"',showErrorMessage=True)
        ws.add_data_validation(dv)
        col=get_column_letter(list(FIELDS).index('unit')+1)
        dv.add(f'{col}2:{col}2001')
        guide=wb.create_sheet('填写说明')
        guide.column_dimensions['A'].width=105
        for line in ['只导入第一张表，保留表头，每行一瓶。','必填：试剂名称、规格、单位、房间、柜号、层位。单位为 mg、g、kg、μL、mL、L。',
                     '标称规格和实际余量均为数值，最多 6 位小数。未知余量留空，不能填成 0。有效期按 YYYY-MM-DD 填写。',
                     '已有瓶号请填写，空白自动生成。首次导入多个相同实物时各占一行。建议以后使用已导出台账中的瓶号。',
                     '同一瓶号不会重复入库。无瓶号时按内容及相同行出现次数去重，不用于更新原记录。']:
            guide.append([line])
    out=BytesIO()
    wb.save(out)
    out.seek(0)
    return out
