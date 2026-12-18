"""Synthetic fixtures only. Render labels with Chrome, never touch a real lab database."""
def label(browser,name='氯化钠',en='Sodium chloride',cas='7647-14-5',size='500 g',batch='A2601'):
    page=browser.new_page(viewport={'width':840,'height':540})
    page.set_content(f"""<style>body{{margin:20px;border:4px solid #062e71;padding:28px 36px;color:#122c56;
    font:32px/1.65 'Microsoft YaHei',sans-serif}}strong{{display:block;font-size:52px}}
    div{{border-bottom:2px solid #142b56;margin-bottom:12px}}i{{float:right;font-style:normal}}</style>
    <div><i>分析纯</i>示例试剂有限公司</div><strong>{name}</strong>{en}<br>
    CAS: {cas}<br>规格: {size}<br>批号: {batch}<br>有效期至: 2029-08-20""")
    data=page.screenshot()
    page.close()
    return data
if __name__=='__main__':
    from playwright.sync_api import sync_playwright
    from pathlib import Path
    import tempfile
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome')
        (Path(tempfile.gettempdir())/'lm-fdu-prototype-tools'/'fixture.png').write_bytes(label(browser))
        browser.close()
