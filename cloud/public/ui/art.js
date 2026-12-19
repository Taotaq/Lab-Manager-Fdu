// Illustrations are generated inline. Shape, glass and cap vary independently.
const bottleStyles=[
 'a1k','c2b','w0g','a0k','c1b','w0k','a2r','c0b',
 'w0b','a1k','c2g','a0k','w1r','c0b','a1k','w0g',
 'a2k','w0g','c1b','a1r','a0k','w0b','c2b','a1k'
];
const bottleHeight=[90,103,81,88,99,86,100,83,82,97,96,80,94,86,98,81,97,80,96,91,78,86,103,93];
const caps={k:'#273536',b:'#2665ae',r:'#b44332',g:'#087b69'};
function artDefs(){
 const glass={a:['#512710','#8c4215','#b35b1a','#81390a','#47200c'],c:['#9ab9bf','#e6f6f8','#f7ffff','#dcf1f4','#96b0b8'],w:['#b5c4cc','#f6fafc','#fff','#eef3f5','#b3c1c5']};
 const grad=(id,colors)=>`<linearGradient id="${id}">${colors.map((c,i)=>`<stop offset="${i*100/(colors.length-1)}%" stop-color="${c}"/>`).join('')}</linearGradient>`;
 return `<svg class="defs" width="0" height="0" aria-hidden="true"><defs>${Object.entries(glass).map(([k,c])=>grad('glass'+k,c)).join('')}
 <linearGradient id="glint"><stop stop-color="#000" stop-opacity=".23"/><stop offset=".24" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity=".02"/><stop offset="1" stop-color="#000" stop-opacity=".23"/></linearGradient>
 <pattern id="threads" width="2" height="5" patternUnits="userSpaceOnUse"><path d="M1 0V5" stroke="#fff" opacity=".29" stroke-width=".5"/></pattern>
 </defs></svg>`
}
function bottle(b){
 const [type,shape,k]=bottleStyles[b.style%24],color=caps[k];
 const w=[39,34,29][shape],neck=[14,9,7][shape],y=[10,17,22][shape],x=22-w/2;
 const path=`M${22-neck} 7 H${22+neck} V${y} C${22+neck} ${y+4} ${22+w/2} ${y+3} ${22+w/2} ${y+10} V61 Q${22+w/2} 65 ${18+w/2} 65 H${x+4} Q${x} 65 ${x} 61 V${y+10} C${x} ${y+3} ${22-neck} ${y+4} ${22-neck} ${y}Z`;
 const top=y+11, ht=58-top, label=b.formula&&b.formula!=='—'?b.formula:b.name;
 return `<svg aria-hidden="true" class="bottle" viewBox="0 0 44 68" style="--size:${bottleHeight[b.style%24]}%">
 <ellipse cx="22" cy="65" rx="${w/2+2}" ry="2.1" fill="#254956" opacity=".17"/>
 <path d="${path}" fill="url(#glass${type})" stroke="${type==='a'?'#663411':'#99aeb5'}" stroke-width=".65"/>
 ${type==='c'?`<rect x="${x+1.5}" y="${top-2}" width="${w-3}" height="${64-top}" rx="3" fill="#91c9dc" opacity=".42"/><ellipse cx="22" cy="${top-2}" rx="${w/2-1}" ry="1.4" fill="#aedcea"/>`:''}
 <path d="M${x+4} 59V${y+10}q0-3 4-4" stroke="white" stroke-width="2.7" stroke-linecap="round" fill="none" opacity=".44"/>
 <path d="M${44-x-3} ${y+9} V60" stroke="white" opacity=".25" stroke-width="1.1"/>
 <rect x="${x+1}" y="${top}" width="${w-2}" height="${ht}" rx="1" fill="#fffef7"/>
 <path d="M${x+1} ${top+2}h${w-2}" stroke="${color}" stroke-width="3"/>
 <text x="22" y="${top+ht*.51}" fill="#293c48" font-weight="700" text-anchor="middle" font-size="${Math.min(6,(w-6)/(label.length*.6))}">${esc(label.slice(0,11))}</text>
 <path d="M${x+5} ${top+ht*.65}h${w-10} m${10-w} 2.5h${w*.48}" stroke="#7c8a89" stroke-width=".9" opacity=".82"/>
 <path d="M${x+1} ${top+ht-1}h${w-2}" stroke="${color}" stroke-width="1.4" opacity=".8"/>
 <rect x="${x+1}" y="${top}" width="${w-2}" height="${ht}" fill="url(#glint)" opacity=".5"/>
 <g transform="translate(${20-neck},1)"><rect width="${2*neck+4}" height="9" rx="1.7" fill="${color}"/><rect width="${2*neck+4}" height="9" rx="1.7" fill="url(#glint)"/><rect width="${2*neck+4}" y="1" height="6.2" fill="url(#threads)"/><path d="M0 8h${2*neck+4}" stroke="black" opacity=".2"/></g></svg>`
}
function logo(){
 return `<div class="brand"><span class="seal" role="img" aria-label="复旦大学校徽"></span><span>Lab Manager Fdu<small>实验室试剂管理</small></span></div>`
}
function molecule(){
 const ring='<path d="M-24 0l12-21h24L24 0 12 21h-24Z M-8 -16H9 M18 0l-9 16 M-10 16l-9-16"/>';
 return `<svg class="molecule" viewBox="0 0 280 140" fill="none" stroke="currentColor" stroke-width="1.15" aria-hidden="true">
 <g transform="translate(98 75) rotate(-18)">${ring}<path d="M-24 0h-25l-13-21m15 21-13 22M-12-21l-12-21h-26M24 0h28l12-21h25M12 21l13 23h28"/><g transform="translate(113 -21)">${ring}</g>
 <path d="M125 0l12 21h24M125-42l12-21h25M137-21h24l12-21"/><g fill="currentColor" stroke="none">${[[-49,0],[-62,-21],[-60,22],[-50,-42],[52,0],[64,-21],[53,44],[137,21],[161,21],[161,-21],[173,-42],[137,-63]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i%2?3:4}"/>`).join('')}</g></g></svg>`
}
// Fine-line scientific illustrations identify each metric without implying historical data.
function engraving(i){
 const dots=[[32,20,5],[20,43,6],[44,51,7],[58,30,6],[78,20,4],[69,55,4],[29,65,3],[9,27,3],[56,8,3]];
 const art=[
  `<path d="M32 20L20 43 44 51 58 30 32 20 44 51 29 65 M58 30l20-10M69 55L58 30 56 8M20 43L9 27M44 51L69 55" stroke-width="2"/>
  ${dots.map(([x,y,r])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${r>5?'currentColor':'var(--paper)'}"/><circle cx="${x-1}" cy="${y-1}" r="1.3" stroke="none" fill="white"/>`).join('')}`,
  `${[19,38,57].map((x,j)=>`<g transform="translate(${x} 0)"><path d="M0 14h12v40a6 6 0 0 1-12 0Z" fill="var(--paper)"/><path d="M2 ${24+j*6}h8V54a4 4 0 0 1-8 0Z" fill="currentColor" opacity=".32" stroke="none"/><rect x="-2" y="11" width="16" height="3" rx="1"/><path d="M0 20h5m-5 5h3m-3 5h5"/></g>`).join('')}
  <path d="M11 39V63M77 39V63M8 39H80V43H8ZM6 62H82V66H6Z" fill="var(--paper)"/>`,
  `<g transform="rotate(-9 42 40)"><rect x="18" y="13" width="44" height="53" rx="4" fill="var(--paper)"/><path d="M31 18h-9v44h36V18H49" fill="white"/><path d="M31 19V12h5a4 4 0 1 1 8 0h5v7Z" fill="var(--paper)"/>
  ${[28,39,50].map(y=>`<path d="M27 ${y}l2 2 4-5m4 3h14m-14 3h9"/>`).join('')}</g>
  <path d="M49 57L69 19Q71 16 74 18T76 22L56 60 48 66Z" fill="var(--paper)"/><path d="M50 56l6 4m11-36 6 3M46 67h29"/>`,
  `<path d="M42 15v-4a4 4 0 0 1 8 0v4M39 60c1 9 13 9 14 0" fill="var(--paper)"/>
  <path d="M19 58v-3c8-6 7-12 8-23a19 19 0 0 1 38 0c1 11 0 17 8 23v3Z" fill="var(--paper)"/><path d="M22 53H70M32 33q0-9 9-13M20 15q-7 6-7 16M72 15q7 6 7 16M15 10Q6 18 6 28M77 10q9 8 9 18"/><path d="M46 27v12m0 5v1" stroke-width="3"/>`
 ];
 return `<svg class="etch" viewBox="0 0 92 76" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><circle cx="45" cy="38" r="34" fill="var(--paper)" stroke="none" opacity=".66"/>${art[i]}</svg>`
}
