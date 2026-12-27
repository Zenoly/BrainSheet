import { escapeHtml } from '#app/components/html'

export function draw(t){
 let a='',f=escapeHtml(t.formula),id=t.diagram
 const txt=(x,y,s,sz=15,c='currentColor')=>'<text x="'+x+'" y="'+y+'" fill="'+c+'" font-size="'+sz+'" font-family="Georgia, serif" text-anchor="middle" dominant-baseline="middle">'+s+'</text>'
 const path=(d,extra='')=>'<path d="'+d+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '+extra+'/>'
 const node=(x,y,r=6)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="#122033" stroke="currentColor" stroke-width="2.4"/>'
 const graph=(pts,edges)=>edges.map(([u,v])=>path('M'+pts[u]+'L'+pts[v])).join('')+pts.map(p=>node(...p)).join('')
 const ar=(x,y,X,Y)=>'<g transform="translate('+x+' '+y+') rotate('+Math.atan2(Y-y,X-x)*180/Math.PI+')">'+path('M0 0H'+Math.hypot(Y-y,X-x)+'l-6 -3m6 3-6 3')+'</g>'
 if(id==='symmetric-difference'){
 a='<path d="M145 38a38 38 0 1 0-76 0a38 38 0 1 0 76 0M191 38a38 38 0 1 0-76 0a38 38 0 1 0 76 0" stroke="currentColor" stroke-width="2" fill="currentColor" fill-opacity=".32" fill-rule="evenodd"/>'+txt(96,44,'A',19)+txt(164,44,'B',19)+txt(130,93,'A △ B',16)
 }else if(['intersection', 'union'].includes(id)){
 const s=id === 'intersection'
 a='<g fill="currentColor" fill-opacity="'+(s?'0.06':'0.39')+'" stroke="currentColor" stroke-width="1.8"><circle cx="107" cy="38" r="32"/><circle cx="153" cy="38" r="32"/></g>'+(s?'<path d="M130 15.75A32 32 0 0 1 130 60.25 A32 32 0 0 1 130 15.75" fill="currentColor"/>':'')+txt(96,39,'A',19)+txt(164,39,'B',19)+txt(130,87,f,17)
 }else if(['injection', 'surjection', 'bijection'].includes(id)){
 let L=[20,47,74],R=id === 'injection'?[14,36,58,80]:id === 'surjection'?[28,66]:L
 a='<g stroke="currentColor" fill="currentColor" fill-opacity=".05" stroke-opacity=".65"><ellipse cx="66" cy="47" rx="26" ry="44"/><ellipse cx="194" cy="47" rx="26" ry="44"/></g>'+L.map((y,i)=>ar(74,y,184,id === 'surjection'?R[i>1?1:0]:id === 'injection'?R[[0,2,3][i]]:R[i])).join('')+L.map(y=>node(66,y,4)).join('')+R.map(y=>node(194,y,4)).join('')+txt(24,48,'A',18)+txt(236,48,'B',18)
 }else if(['symmetry', 'antisymmetry', 'transitivity'].includes(id)){
 a=ar(66,61,113,31)+ar(147,31,194,61)+(id === 'transitivity'?ar(68,74,192,74):id === 'symmetry'?ar(117,39,72,68)+ar(188,68,143,39):'')+[[50,72,'x'],[130,22,'y'],[210,72,'z']].map(([x,y,s])=>node(x,y,17)+txt(x,y,s,18)).join('')
 }else if(['tree', 'spanning-tree', 'mst'].includes(id)){
 a=graph([[130,10],[78,46],[182,46],[45,83],[108,83],[155,83],[215,83]],[[0,1],[0,2],[1,3],[1,4],[2,5],[2,6]])
 if(id === 'spanning-tree')a+=path('M78 46H182M108 83H155M45 83H108','opacity=".4" stroke-dasharray="5 5"')
 if(id === 'mst')a+=path('M78 46H182','opacity=".45" stroke-dasharray="4 4"')+txt(130,40,8)+txt(99,19,2)+txt(162,19,1)+txt(51,60,3)+txt(105,60,2)+txt(153,60,4)+txt(211,60,1)
 }else if(id === 'euler-circuit')a=graph([[45,14],[45,80],[130,47],[215,14],[215,80]],[[0,1],[1,2],[2,0],[2,3],[3,4],[4,2]])
 else if(id === 'hamilton-cycle'||id === 'euler-formula')a=graph([[65,13],[195,13],[195,81],[65,81]],[[0,1],[1,2],[2,3],[3,0],[0,2]])
 else if(id === 'handshake')a=graph([[48,47],[95,12],[165,12],[212,47],[165,82],[95,82]],[[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[1,5],[2,4],[1,4]])
 else if(id === 'bipartite')a=graph([[70,14],[70,47],[70,80],[190,14],[190,47],[190,80]],[[0,3],[0,4],[1,3],[1,5],[2,4],[2,5]])
 else if(id === 'hasse')a=path('M130 12L70 47L130 82L190 47Z')+[[130,12,6],[70,47,2],[190,47,3],[130,82,1]].map(([x,y,s])=>node(x,y,11)+txt(x,y,s)).join('')
 else if(id === 'contrapositive'||id === 'converse')a=txt(130,24,'p  →  q',24)+path('M68 46H192','opacity=".3" stroke-dasharray="3 4"')+txt(130,73,id === 'contrapositive'?'¬q  →  ¬p':'q  →  p',24)
 return '<div class="art">'+(a?'<svg viewBox="0 0 260 94" role="img" aria-label="'+f+'">'+a+'</svg>':'<div class="formula">'+f+'</div>')+'</div>'
}
