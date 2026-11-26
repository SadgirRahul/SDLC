import{g as ye,s as ge,m as pe,n as ve,a as xe,b as Te,_ as c,c as ct,d as be,as as U,l as wt,j as we,i as _e,t as De,u as Se}from"./mermaid.core-CEJYNopV.js";import{c as Ft,g as Yt,s as gt,t as Ce,l as Ee,h as Me,a as Xt,d as qt,e as Ae,f as Ie,i as Le,j as Fe,k as Ye,m as We,n as Ve,p as Ut,q as Zt,r as Qt,u as Kt,v as Jt}from"./index-D4mABnMn.js";function vt(t,e){return t==null||e==null?NaN:t<e?-1:t>e?1:t>=e?0:NaN}function ze(t,e){return t==null||e==null?NaN:e<t?-1:e>t?1:e>=t?0:NaN}function ne(t){let e,r,n;t.length!==2?(e=vt,r=(g,x)=>vt(t(g),x),n=(g,x)=>t(g)-x):(e=t===vt||t===ze?t:Oe,r=t,n=t);function i(g,x,v=0,y=g.length){if(v<y){if(e(x,x)!==0)return y;do{const D=v+y>>>1;r(g[D],x)<0?v=D+1:y=D}while(v<y)}return v}function m(g,x,v=0,y=g.length){if(v<y){if(e(x,x)!==0)return y;do{const D=v+y>>>1;r(g[D],x)<=0?v=D+1:y=D}while(v<y)}return v}function d(g,x,v=0,y=g.length){const D=i(g,x,v,y-1);return D>v&&n(g[D-1],x)>-n(g[D],x)?D-1:D}return{left:i,center:d,right:m}}function Oe(){return 0}function Ne(t){return t===null?NaN:+t}ne(vt);ne(Ne).center;function Pe(t,e){let r;if(e===void 0)for(const n of t)n!=null&&(r<n||r===void 0&&n>=n)&&(r=n);else{let n=-1;for(let i of t)(i=e(i,++n,t))!=null&&(r<i||r===void 0&&i>=i)&&(r=i)}return r}function Re(t,e){let r;if(e===void 0)for(const n of t)n!=null&&(r>n||r===void 0&&n>=n)&&(r=n);else{let n=-1;for(let i of t)(i=e(i,++n,t))!=null&&(r>i||r===void 0&&i>=i)&&(r=i)}return r}function Be(t){return t}var xt=1,Ct=2,Et=3,pt=4,$t=1e-6;function He(t){return"translate("+t+",0)"}function Ge(t){return"translate(0,"+t+")"}function je(t){return e=>+t(e)}function Xe(t,e){return e=Math.max(0,t.bandwidth()-e*2)/2,t.round()&&(e=Math.round(e)),r=>+t(r)+e}function qe(){return!this.__axis}function ie(t,e){var r=[],n=null,i=null,m=6,d=6,g=3,x=typeof window<"u"&&window.devicePixelRatio>1?0:.5,v=t===xt||t===pt?-1:1,y=t===pt||t===Ct?"x":"y",D=t===xt||t===Et?He:Ge;function M(T){var G=n??(e.ticks?e.ticks.apply(e,r):e.domain()),L=i??(e.tickFormat?e.tickFormat.apply(e,r):Be),b=Math.max(m,0)+g,A=e.range(),F=+A[0]+x,Y=+A[A.length-1]+x,R=(e.bandwidth?Xe:je)(e.copy(),x),P=T.selection?T.selection():T,j=P.selectAll(".domain").data([null]),O=P.selectAll(".tick").data(G,e).order(),p=O.exit(),S=O.enter().append("g").attr("class","tick"),w=O.select("line"),_=O.select("text");j=j.merge(j.enter().insert("path",".tick").attr("class","domain").attr("stroke","currentColor")),O=O.merge(S),w=w.merge(S.append("line").attr("stroke","currentColor").attr(y+"2",v*m)),_=_.merge(S.append("text").attr("fill","currentColor").attr(y,v*b).attr("dy",t===xt?"0em":t===Et?"0.71em":"0.32em")),T!==P&&(j=j.transition(T),O=O.transition(T),w=w.transition(T),_=_.transition(T),p=p.transition(T).attr("opacity",$t).attr("transform",function(k){return isFinite(k=R(k))?D(k+x):this.getAttribute("transform")}),S.attr("opacity",$t).attr("transform",function(k){var C=this.parentNode.__axis;return D((C&&isFinite(C=C(k))?C:R(k))+x)})),p.remove(),j.attr("d",t===pt||t===Ct?d?"M"+v*d+","+F+"H"+x+"V"+Y+"H"+v*d:"M"+x+","+F+"V"+Y:d?"M"+F+","+v*d+"V"+x+"H"+Y+"V"+v*d:"M"+F+","+x+"H"+Y),O.attr("opacity",1).attr("transform",function(k){return D(R(k)+x)}),w.attr(y+"2",v*m),_.attr(y,v*b).text(L),P.filter(qe).attr("fill","none").attr("font-size",10).attr("font-family","sans-serif").attr("text-anchor",t===Ct?"start":t===pt?"end":"middle"),P.each(function(){this.__axis=R})}return M.scale=function(T){return arguments.length?(e=T,M):e},M.ticks=function(){return r=Array.from(arguments),M},M.tickArguments=function(T){return arguments.length?(r=T==null?[]:Array.from(T),M):r.slice()},M.tickValues=function(T){return arguments.length?(n=T==null?null:Array.from(T),M):n&&n.slice()},M.tickFormat=function(T){return arguments.length?(i=T,M):i},M.tickSize=function(T){return arguments.length?(m=d=+T,M):m},M.tickSizeInner=function(T){return arguments.length?(m=+T,M):m},M.tickSizeOuter=function(T){return arguments.length?(d=+T,M):d},M.tickPadding=function(T){return arguments.length?(g=+T,M):g},M.offset=function(T){return arguments.length?(x=+T,M):x},M}function Ue(t){return ie(xt,t)}function Ze(t){return ie(Et,t)}var se={exports:{}};(function(t,e){(function(r,n){t.exports=n()})(Ft,function(){var r="day";return function(n,i,m){var d=function(v){return v.add(4-v.isoWeekday(),r)},g=i.prototype;g.isoWeekYear=function(){return d(this).year()},g.isoWeek=function(v){if(!this.$utils().u(v))return this.add(7*(v-this.isoWeek()),r);var y,D,M,T,G=d(this),L=(y=this.isoWeekYear(),D=this.$u,M=(D?m.utc:m)().year(y).startOf("year"),T=4-M.isoWeekday(),M.isoWeekday()>4&&(T+=7),M.add(T,r));return G.diff(L,"week")+1},g.isoWeekday=function(v){return this.$utils().u(v)?this.day()||7:this.day(this.day()%7?v:v-7)};var x=g.startOf;g.startOf=function(v,y){var D=this.$utils(),M=!!D.u(y)||y;return D.p(v)==="isoweek"?M?this.date(this.date()-(this.isoWeekday()-1)).startOf("day"):this.date(this.date()-1-(this.isoWeekday()-1)+7).endOf("day"):x.bind(this)(v,y)}}})})(se);var Qe=se.exports;const Ke=Yt(Qe);var ae={exports:{}};(function(t,e){(function(r,n){t.exports=n()})(Ft,function(){var r={LTS:"h:mm:ss A",LT:"h:mm A",L:"MM/DD/YYYY",LL:"MMMM D, YYYY",LLL:"MMMM D, YYYY h:mm A",LLLL:"dddd, MMMM D, YYYY h:mm A"},n=/(\[[^[]*\])|([-_:/.,()\s]+)|(A|a|Q|YYYY|YY?|ww?|MM?M?M?|Do|DD?|hh?|HH?|mm?|ss?|S{1,3}|z|ZZ?)/g,i=/\d/,m=/\d\d/,d=/\d\d?/,g=/\d*[^-_:/,()\s\d]+/,x={},v=function(b){return(b=+b)+(b>68?1900:2e3)},y=function(b){return function(A){this[b]=+A}},D=[/[+-]\d\d:?(\d\d)?|Z/,function(b){(this.zone||(this.zone={})).offset=function(A){if(!A||A==="Z")return 0;var F=A.match(/([+-]|\d\d)/g),Y=60*F[1]+(+F[2]||0);return Y===0?0:F[0]==="+"?-Y:Y}(b)}],M=function(b){var A=x[b];return A&&(A.indexOf?A:A.s.concat(A.f))},T=function(b,A){var F,Y=x.meridiem;if(Y){for(var R=1;R<=24;R+=1)if(b.indexOf(Y(R,0,A))>-1){F=R>12;break}}else F=b===(A?"pm":"PM");return F},G={A:[g,function(b){this.afternoon=T(b,!1)}],a:[g,function(b){this.afternoon=T(b,!0)}],Q:[i,function(b){this.month=3*(b-1)+1}],S:[i,function(b){this.milliseconds=100*+b}],SS:[m,function(b){this.milliseconds=10*+b}],SSS:[/\d{3}/,function(b){this.milliseconds=+b}],s:[d,y("seconds")],ss:[d,y("seconds")],m:[d,y("minutes")],mm:[d,y("minutes")],H:[d,y("hours")],h:[d,y("hours")],HH:[d,y("hours")],hh:[d,y("hours")],D:[d,y("day")],DD:[m,y("day")],Do:[g,function(b){var A=x.ordinal,F=b.match(/\d+/);if(this.day=F[0],A)for(var Y=1;Y<=31;Y+=1)A(Y).replace(/\[|\]/g,"")===b&&(this.day=Y)}],w:[d,y("week")],ww:[m,y("week")],M:[d,y("month")],MM:[m,y("month")],MMM:[g,function(b){var A=M("months"),F=(M("monthsShort")||A.map(function(Y){return Y.slice(0,3)})).indexOf(b)+1;if(F<1)throw new Error;this.month=F%12||F}],MMMM:[g,function(b){var A=M("months").indexOf(b)+1;if(A<1)throw new Error;this.month=A%12||A}],Y:[/[+-]?\d+/,y("year")],YY:[m,function(b){this.year=v(b)}],YYYY:[/\d{4}/,y("year")],Z:D,ZZ:D};function L(b){var A,F;A=b,F=x&&x.formats;for(var Y=(b=A.replace(/(\[[^\]]+])|(LTS?|l{1,4}|L{1,4})/g,function(w,_,k){var C=k&&k.toUpperCase();return _||F[k]||r[k]||F[C].replace(/(\[[^\]]+])|(MMMM|MM|DD|dddd)/g,function(o,l,h){return l||h.slice(1)})})).match(n),R=Y.length,P=0;P<R;P+=1){var j=Y[P],O=G[j],p=O&&O[0],S=O&&O[1];Y[P]=S?{regex:p,parser:S}:j.replace(/^\[|\]$/g,"")}return function(w){for(var _={},k=0,C=0;k<R;k+=1){var o=Y[k];if(typeof o=="string")C+=o.length;else{var l=o.regex,h=o.parser,f=w.slice(C),E=l.exec(f)[0];h.call(_,E),w=w.replace(E,"")}}return function(a){var u=a.afternoon;if(u!==void 0){var s=a.hours;u?s<12&&(a.hours+=12):s===12&&(a.hours=0),delete a.afternoon}}(_),_}}return function(b,A,F){F.p.customParseFormat=!0,b&&b.parseTwoDigitYear&&(v=b.parseTwoDigitYear);var Y=A.prototype,R=Y.parse;Y.parse=function(P){var j=P.date,O=P.utc,p=P.args;this.$u=O;var S=p[1];if(typeof S=="string"){var w=p[2]===!0,_=p[3]===!0,k=w||_,C=p[2];_&&(C=p[2]),x=this.$locale(),!w&&C&&(x=F.Ls[C]),this.$d=function(f,E,a,u){try{if(["x","X"].indexOf(E)>-1)return new Date((E==="X"?1e3:1)*f);var s=L(E)(f),W=s.year,I=s.month,V=s.day,X=s.hours,z=s.minutes,N=s.seconds,K=s.milliseconds,st=s.zone,at=s.week,dt=new Date,ft=V||(W||I?1:dt.getDate()),ot=W||dt.getFullYear(),B=0;W&&!I||(B=I>0?I-1:dt.getMonth());var Q,q=X||0,nt=z||0,J=N||0,rt=K||0;return st?new Date(Date.UTC(ot,B,ft,q,nt,J,rt+60*st.offset*1e3)):a?new Date(Date.UTC(ot,B,ft,q,nt,J,rt)):(Q=new Date(ot,B,ft,q,nt,J,rt),at&&(Q=u(Q).week(at).toDate()),Q)}catch{return new Date("")}}(j,S,O,F),this.init(),C&&C!==!0&&(this.$L=this.locale(C).$L),k&&j!=this.format(S)&&(this.$d=new Date("")),x={}}else if(S instanceof Array)for(var o=S.length,l=1;l<=o;l+=1){p[1]=S[l-1];var h=F.apply(this,p);if(h.isValid()){this.$d=h.$d,this.$L=h.$L,this.init();break}l===o&&(this.$d=new Date(""))}else R.call(this,P)}}})})(ae);var Je=ae.exports;const $e=Yt(Je);var oe={exports:{}};(function(t,e){(function(r,n){t.exports=n()})(Ft,function(){return function(r,n){var i=n.prototype,m=i.format;i.format=function(d){var g=this,x=this.$locale();if(!this.isValid())return m.bind(this)(d);var v=this.$utils(),y=(d||"YYYY-MM-DDTHH:mm:ssZ").replace(/\[([^\]]+)]|Q|wo|ww|w|WW|W|zzz|z|gggg|GGGG|Do|X|x|k{1,2}|S/g,function(D){switch(D){case"Q":return Math.ceil((g.$M+1)/3);case"Do":return x.ordinal(g.$D);case"gggg":return g.weekYear();case"GGGG":return g.isoWeekYear();case"wo":return x.ordinal(g.week(),"W");case"w":case"ww":return v.s(g.week(),D==="w"?1:2,"0");case"W":case"WW":return v.s(g.isoWeek(),D==="W"?1:2,"0");case"k":case"kk":return v.s(String(g.$H===0?24:g.$H),D==="k"?1:2,"0");case"X":return Math.floor(g.$d.getTime()/1e3);case"x":return g.$d.getTime();case"z":return"["+g.offsetName()+"]";case"zzz":return"["+g.offsetName("long")+"]";default:return D}});return m.bind(this)(y)}}})})(oe);var tr=oe.exports;const er=Yt(tr);var Mt=function(){var t=c(function(C,o,l,h){for(l=l||{},h=C.length;h--;l[C[h]]=o);return l},"o"),e=[6,8,10,12,13,14,15,16,17,18,20,21,22,23,24,25,26,27,28,29,30,31,33,35,36,38,40],r=[1,26],n=[1,27],i=[1,28],m=[1,29],d=[1,30],g=[1,31],x=[1,32],v=[1,33],y=[1,34],D=[1,9],M=[1,10],T=[1,11],G=[1,12],L=[1,13],b=[1,14],A=[1,15],F=[1,16],Y=[1,19],R=[1,20],P=[1,21],j=[1,22],O=[1,23],p=[1,25],S=[1,35],w={trace:c(function(){},"trace"),yy:{},symbols_:{error:2,start:3,gantt:4,document:5,EOF:6,line:7,SPACE:8,statement:9,NL:10,weekday:11,weekday_monday:12,weekday_tuesday:13,weekday_wednesday:14,weekday_thursday:15,weekday_friday:16,weekday_saturday:17,weekday_sunday:18,weekend:19,weekend_friday:20,weekend_saturday:21,dateFormat:22,inclusiveEndDates:23,topAxis:24,axisFormat:25,tickInterval:26,excludes:27,includes:28,todayMarker:29,title:30,acc_title:31,acc_title_value:32,acc_descr:33,acc_descr_value:34,acc_descr_multiline_value:35,section:36,clickStatement:37,taskTxt:38,taskData:39,click:40,callbackname:41,callbackargs:42,href:43,clickStatementDebug:44,$accept:0,$end:1},terminals_:{2:"error",4:"gantt",6:"EOF",8:"SPACE",10:"NL",12:"weekday_monday",13:"weekday_tuesday",14:"weekday_wednesday",15:"weekday_thursday",16:"weekday_friday",17:"weekday_saturday",18:"weekday_sunday",20:"weekend_friday",21:"weekend_saturday",22:"dateFormat",23:"inclusiveEndDates",24:"topAxis",25:"axisFormat",26:"tickInterval",27:"excludes",28:"includes",29:"todayMarker",30:"title",31:"acc_title",32:"acc_title_value",33:"acc_descr",34:"acc_descr_value",35:"acc_descr_multiline_value",36:"section",38:"taskTxt",39:"taskData",40:"click",41:"callbackname",42:"callbackargs",43:"href"},productions_:[0,[3,3],[5,0],[5,2],[7,2],[7,1],[7,1],[7,1],[11,1],[11,1],[11,1],[11,1],[11,1],[11,1],[11,1],[19,1],[19,1],[9,1],[9,1],[9,1],[9,1],[9,1],[9,1],[9,1],[9,1],[9,1],[9,1],[9,1],[9,2],[9,2],[9,1],[9,1],[9,1],[9,2],[37,2],[37,3],[37,3],[37,4],[37,3],[37,4],[37,2],[44,2],[44,3],[44,3],[44,4],[44,3],[44,4],[44,2]],performAction:c(function(o,l,h,f,E,a,u){var s=a.length-1;switch(E){case 1:return a[s-1];case 2:this.$=[];break;case 3:a[s-1].push(a[s]),this.$=a[s-1];break;case 4:case 5:this.$=a[s];break;case 6:case 7:this.$=[];break;case 8:f.setWeekday("monday");break;case 9:f.setWeekday("tuesday");break;case 10:f.setWeekday("wednesday");break;case 11:f.setWeekday("thursday");break;case 12:f.setWeekday("friday");break;case 13:f.setWeekday("saturday");break;case 14:f.setWeekday("sunday");break;case 15:f.setWeekend("friday");break;case 16:f.setWeekend("saturday");break;case 17:f.setDateFormat(a[s].substr(11)),this.$=a[s].substr(11);break;case 18:f.enableInclusiveEndDates(),this.$=a[s].substr(18);break;case 19:f.TopAxis(),this.$=a[s].substr(8);break;case 20:f.setAxisFormat(a[s].substr(11)),this.$=a[s].substr(11);break;case 21:f.setTickInterval(a[s].substr(13)),this.$=a[s].substr(13);break;case 22:f.setExcludes(a[s].substr(9)),this.$=a[s].substr(9);break;case 23:f.setIncludes(a[s].substr(9)),this.$=a[s].substr(9);break;case 24:f.setTodayMarker(a[s].substr(12)),this.$=a[s].substr(12);break;case 27:f.setDiagramTitle(a[s].substr(6)),this.$=a[s].substr(6);break;case 28:this.$=a[s].trim(),f.setAccTitle(this.$);break;case 29:case 30:this.$=a[s].trim(),f.setAccDescription(this.$);break;case 31:f.addSection(a[s].substr(8)),this.$=a[s].substr(8);break;case 33:f.addTask(a[s-1],a[s]),this.$="task";break;case 34:this.$=a[s-1],f.setClickEvent(a[s-1],a[s],null);break;case 35:this.$=a[s-2],f.setClickEvent(a[s-2],a[s-1],a[s]);break;case 36:this.$=a[s-2],f.setClickEvent(a[s-2],a[s-1],null),f.setLink(a[s-2],a[s]);break;case 37:this.$=a[s-3],f.setClickEvent(a[s-3],a[s-2],a[s-1]),f.setLink(a[s-3],a[s]);break;case 38:this.$=a[s-2],f.setClickEvent(a[s-2],a[s],null),f.setLink(a[s-2],a[s-1]);break;case 39:this.$=a[s-3],f.setClickEvent(a[s-3],a[s-1],a[s]),f.setLink(a[s-3],a[s-2]);break;case 40:this.$=a[s-1],f.setLink(a[s-1],a[s]);break;case 41:case 47:this.$=a[s-1]+" "+a[s];break;case 42:case 43:case 45:this.$=a[s-2]+" "+a[s-1]+" "+a[s];break;case 44:case 46:this.$=a[s-3]+" "+a[s-2]+" "+a[s-1]+" "+a[s];break}},"anonymous"),table:[{3:1,4:[1,2]},{1:[3]},t(e,[2,2],{5:3}),{6:[1,4],7:5,8:[1,6],9:7,10:[1,8],11:17,12:r,13:n,14:i,15:m,16:d,17:g,18:x,19:18,20:v,21:y,22:D,23:M,24:T,25:G,26:L,27:b,28:A,29:F,30:Y,31:R,33:P,35:j,36:O,37:24,38:p,40:S},t(e,[2,7],{1:[2,1]}),t(e,[2,3]),{9:36,11:17,12:r,13:n,14:i,15:m,16:d,17:g,18:x,19:18,20:v,21:y,22:D,23:M,24:T,25:G,26:L,27:b,28:A,29:F,30:Y,31:R,33:P,35:j,36:O,37:24,38:p,40:S},t(e,[2,5]),t(e,[2,6]),t(e,[2,17]),t(e,[2,18]),t(e,[2,19]),t(e,[2,20]),t(e,[2,21]),t(e,[2,22]),t(e,[2,23]),t(e,[2,24]),t(e,[2,25]),t(e,[2,26]),t(e,[2,27]),{32:[1,37]},{34:[1,38]},t(e,[2,30]),t(e,[2,31]),t(e,[2,32]),{39:[1,39]},t(e,[2,8]),t(e,[2,9]),t(e,[2,10]),t(e,[2,11]),t(e,[2,12]),t(e,[2,13]),t(e,[2,14]),t(e,[2,15]),t(e,[2,16]),{41:[1,40],43:[1,41]},t(e,[2,4]),t(e,[2,28]),t(e,[2,29]),t(e,[2,33]),t(e,[2,34],{42:[1,42],43:[1,43]}),t(e,[2,40],{41:[1,44]}),t(e,[2,35],{43:[1,45]}),t(e,[2,36]),t(e,[2,38],{42:[1,46]}),t(e,[2,37]),t(e,[2,39])],defaultActions:{},parseError:c(function(o,l){if(l.recoverable)this.trace(o);else{var h=new Error(o);throw h.hash=l,h}},"parseError"),parse:c(function(o){var l=this,h=[0],f=[],E=[null],a=[],u=this.table,s="",W=0,I=0,V=2,X=1,z=a.slice.call(arguments,1),N=Object.create(this.lexer),K={yy:{}};for(var st in this.yy)Object.prototype.hasOwnProperty.call(this.yy,st)&&(K.yy[st]=this.yy[st]);N.setInput(o,K.yy),K.yy.lexer=N,K.yy.parser=this,typeof N.yylloc>"u"&&(N.yylloc={});var at=N.yylloc;a.push(at);var dt=N.options&&N.options.ranges;typeof K.yy.parseError=="function"?this.parseError=K.yy.parseError:this.parseError=Object.getPrototypeOf(this).parseError;function ft(Z){h.length=h.length-2*Z,E.length=E.length-Z,a.length=a.length-Z}c(ft,"popStack");function ot(){var Z;return Z=f.pop()||N.lex()||X,typeof Z!="number"&&(Z instanceof Array&&(f=Z,Z=f.pop()),Z=l.symbols_[Z]||Z),Z}c(ot,"lex");for(var B,Q,q,nt,J={},rt,$,jt,yt;;){if(Q=h[h.length-1],this.defaultActions[Q]?q=this.defaultActions[Q]:((B===null||typeof B>"u")&&(B=ot()),q=u[Q]&&u[Q][B]),typeof q>"u"||!q.length||!q[0]){var St="";yt=[];for(rt in u[Q])this.terminals_[rt]&&rt>V&&yt.push("'"+this.terminals_[rt]+"'");N.showPosition?St="Parse error on line "+(W+1)+`:
`+N.showPosition()+`
Expecting `+yt.join(", ")+", got '"+(this.terminals_[B]||B)+"'":St="Parse error on line "+(W+1)+": Unexpected "+(B==X?"end of input":"'"+(this.terminals_[B]||B)+"'"),this.parseError(St,{text:N.match,token:this.terminals_[B]||B,line:N.yylineno,loc:at,expected:yt})}if(q[0]instanceof Array&&q.length>1)throw new Error("Parse Error: multiple actions possible at state: "+Q+", token: "+B);switch(q[0]){case 1:h.push(B),E.push(N.yytext),a.push(N.yylloc),h.push(q[1]),B=null,I=N.yyleng,s=N.yytext,W=N.yylineno,at=N.yylloc;break;case 2:if($=this.productions_[q[1]][1],J.$=E[E.length-$],J._$={first_line:a[a.length-($||1)].first_line,last_line:a[a.length-1].last_line,first_column:a[a.length-($||1)].first_column,last_column:a[a.length-1].last_column},dt&&(J._$.range=[a[a.length-($||1)].range[0],a[a.length-1].range[1]]),nt=this.performAction.apply(J,[s,I,W,K.yy,q[1],E,a].concat(z)),typeof nt<"u")return nt;$&&(h=h.slice(0,-1*$*2),E=E.slice(0,-1*$),a=a.slice(0,-1*$)),h.push(this.productions_[q[1]][0]),E.push(J.$),a.push(J._$),jt=u[h[h.length-2]][h[h.length-1]],h.push(jt);break;case 3:return!0}}return!0},"parse")},_=function(){var C={EOF:1,parseError:c(function(l,h){if(this.yy.parser)this.yy.parser.parseError(l,h);else throw new Error(l)},"parseError"),setInput:c(function(o,l){return this.yy=l||this.yy||{},this._input=o,this._more=this._backtrack=this.done=!1,this.yylineno=this.yyleng=0,this.yytext=this.matched=this.match="",this.conditionStack=["INITIAL"],this.yylloc={first_line:1,first_column:0,last_line:1,last_column:0},this.options.ranges&&(this.yylloc.range=[0,0]),this.offset=0,this},"setInput"),input:c(function(){var o=this._input[0];this.yytext+=o,this.yyleng++,this.offset++,this.match+=o,this.matched+=o;var l=o.match(/(?:\r\n?|\n).*/g);return l?(this.yylineno++,this.yylloc.last_line++):this.yylloc.last_column++,this.options.ranges&&this.yylloc.range[1]++,this._input=this._input.slice(1),o},"input"),unput:c(function(o){var l=o.length,h=o.split(/(?:\r\n?|\n)/g);this._input=o+this._input,this.yytext=this.yytext.substr(0,this.yytext.length-l),this.offset-=l;var f=this.match.split(/(?:\r\n?|\n)/g);this.match=this.match.substr(0,this.match.length-1),this.matched=this.matched.substr(0,this.matched.length-1),h.length-1&&(this.yylineno-=h.length-1);var E=this.yylloc.range;return this.yylloc={first_line:this.yylloc.first_line,last_line:this.yylineno+1,first_column:this.yylloc.first_column,last_column:h?(h.length===f.length?this.yylloc.first_column:0)+f[f.length-h.length].length-h[0].length:this.yylloc.first_column-l},this.options.ranges&&(this.yylloc.range=[E[0],E[0]+this.yyleng-l]),this.yyleng=this.yytext.length,this},"unput"),more:c(function(){return this._more=!0,this},"more"),reject:c(function(){if(this.options.backtrack_lexer)this._backtrack=!0;else return this.parseError("Lexical error on line "+(this.yylineno+1)+`. You can only invoke reject() in the lexer when the lexer is of the backtracking persuasion (options.backtrack_lexer = true).
`+this.showPosition(),{text:"",token:null,line:this.yylineno});return this},"reject"),less:c(function(o){this.unput(this.match.slice(o))},"less"),pastInput:c(function(){var o=this.matched.substr(0,this.matched.length-this.match.length);return(o.length>20?"...":"")+o.substr(-20).replace(/\n/g,"")},"pastInput"),upcomingInput:c(function(){var o=this.match;return o.length<20&&(o+=this._input.substr(0,20-o.length)),(o.substr(0,20)+(o.length>20?"...":"")).replace(/\n/g,"")},"upcomingInput"),showPosition:c(function(){var o=this.pastInput(),l=new Array(o.length+1).join("-");return o+this.upcomingInput()+`
`+l+"^"},"showPosition"),test_match:c(function(o,l){var h,f,E;if(this.options.backtrack_lexer&&(E={yylineno:this.yylineno,yylloc:{first_line:this.yylloc.first_line,last_line:this.last_line,first_column:this.yylloc.first_column,last_column:this.yylloc.last_column},yytext:this.yytext,match:this.match,matches:this.matches,matched:this.matched,yyleng:this.yyleng,offset:this.offset,_more:this._more,_input:this._input,yy:this.yy,conditionStack:this.conditionStack.slice(0),done:this.done},this.options.ranges&&(E.yylloc.range=this.yylloc.range.slice(0))),f=o[0].match(/(?:\r\n?|\n).*/g),f&&(this.yylineno+=f.length),this.yylloc={first_line:this.yylloc.last_line,last_line:this.yylineno+1,first_column:this.yylloc.last_column,last_column:f?f[f.length-1].length-f[f.length-1].match(/\r?\n?/)[0].length:this.yylloc.last_column+o[0].length},this.yytext+=o[0],this.match+=o[0],this.matches=o,this.yyleng=this.yytext.length,this.options.ranges&&(this.yylloc.range=[this.offset,this.offset+=this.yyleng]),this._more=!1,this._backtrack=!1,this._input=this._input.slice(o[0].length),this.matched+=o[0],h=this.performAction.call(this,this.yy,this,l,this.conditionStack[this.conditionStack.length-1]),this.done&&this._input&&(this.done=!1),h)return h;if(this._backtrack){for(var a in E)this[a]=E[a];return!1}return!1},"test_match"),next:c(function(){if(this.done)return this.EOF;this._input||(this.done=!0);var o,l,h,f;this._more||(this.yytext="",this.match="");for(var E=this._currentRules(),a=0;a<E.length;a++)if(h=this._input.match(this.rules[E[a]]),h&&(!l||h[0].length>l[0].length)){if(l=h,f=a,this.options.backtrack_lexer){if(o=this.test_match(h,E[a]),o!==!1)return o;if(this._backtrack){l=!1;continue}else return!1}else if(!this.options.flex)break}return l?(o=this.test_match(l,E[f]),o!==!1?o:!1):this._input===""?this.EOF:this.parseError("Lexical error on line "+(this.yylineno+1)+`. Unrecognized text.
`+this.showPosition(),{text:"",token:null,line:this.yylineno})},"next"),lex:c(function(){var l=this.next();return l||this.lex()},"lex"),begin:c(function(l){this.conditionStack.push(l)},"begin"),popState:c(function(){var l=this.conditionStack.length-1;return l>0?this.conditionStack.pop():this.conditionStack[0]},"popState"),_currentRules:c(function(){return this.conditionStack.length&&this.conditionStack[this.conditionStack.length-1]?this.conditions[this.conditionStack[this.conditionStack.length-1]].rules:this.conditions.INITIAL.rules},"_currentRules"),topState:c(function(l){return l=this.conditionStack.length-1-Math.abs(l||0),l>=0?this.conditionStack[l]:"INITIAL"},"topState"),pushState:c(function(l){this.begin(l)},"pushState"),stateStackSize:c(function(){return this.conditionStack.length},"stateStackSize"),options:{"case-insensitive":!0},performAction:c(function(l,h,f,E){switch(f){case 0:return this.begin("open_directive"),"open_directive";case 1:return this.begin("acc_title"),31;case 2:return this.popState(),"acc_title_value";case 3:return this.begin("acc_descr"),33;case 4:return this.popState(),"acc_descr_value";case 5:this.begin("acc_descr_multiline");break;case 6:this.popState();break;case 7:return"acc_descr_multiline_value";case 8:break;case 9:break;case 10:break;case 11:return 10;case 12:break;case 13:break;case 14:this.begin("href");break;case 15:this.popState();break;case 16:return 43;case 17:this.begin("callbackname");break;case 18:this.popState();break;case 19:this.popState(),this.begin("callbackargs");break;case 20:return 41;case 21:this.popState();break;case 22:return 42;case 23:this.begin("click");break;case 24:this.popState();break;case 25:return 40;case 26:return 4;case 27:return 22;case 28:return 23;case 29:return 24;case 30:return 25;case 31:return 26;case 32:return 28;case 33:return 27;case 34:return 29;case 35:return 12;case 36:return 13;case 37:return 14;case 38:return 15;case 39:return 16;case 40:return 17;case 41:return 18;case 42:return 20;case 43:return 21;case 44:return"date";case 45:return 30;case 46:return"accDescription";case 47:return 36;case 48:return 38;case 49:return 39;case 50:return":";case 51:return 6;case 52:return"INVALID"}},"anonymous"),rules:[/^(?:%%\{)/i,/^(?:accTitle\s*:\s*)/i,/^(?:(?!\n||)*[^\n]*)/i,/^(?:accDescr\s*:\s*)/i,/^(?:(?!\n||)*[^\n]*)/i,/^(?:accDescr\s*\{\s*)/i,/^(?:[\}])/i,/^(?:[^\}]*)/i,/^(?:%%(?!\{)*[^\n]*)/i,/^(?:[^\}]%%*[^\n]*)/i,/^(?:%%*[^\n]*[\n]*)/i,/^(?:[\n]+)/i,/^(?:\s+)/i,/^(?:%[^\n]*)/i,/^(?:href[\s]+["])/i,/^(?:["])/i,/^(?:[^"]*)/i,/^(?:call[\s]+)/i,/^(?:\([\s]*\))/i,/^(?:\()/i,/^(?:[^(]*)/i,/^(?:\))/i,/^(?:[^)]*)/i,/^(?:click[\s]+)/i,/^(?:[\s\n])/i,/^(?:[^\s\n]*)/i,/^(?:gantt\b)/i,/^(?:dateFormat\s[^#\n;]+)/i,/^(?:inclusiveEndDates\b)/i,/^(?:topAxis\b)/i,/^(?:axisFormat\s[^#\n;]+)/i,/^(?:tickInterval\s[^#\n;]+)/i,/^(?:includes\s[^#\n;]+)/i,/^(?:excludes\s[^#\n;]+)/i,/^(?:todayMarker\s[^\n;]+)/i,/^(?:weekday\s+monday\b)/i,/^(?:weekday\s+tuesday\b)/i,/^(?:weekday\s+wednesday\b)/i,/^(?:weekday\s+thursday\b)/i,/^(?:weekday\s+friday\b)/i,/^(?:weekday\s+saturday\b)/i,/^(?:weekday\s+sunday\b)/i,/^(?:weekend\s+friday\b)/i,/^(?:weekend\s+saturday\b)/i,/^(?:\d\d\d\d-\d\d-\d\d\b)/i,/^(?:title\s[^\n]+)/i,/^(?:accDescription\s[^#\n;]+)/i,/^(?:section\s[^\n]+)/i,/^(?:[^:\n]+)/i,/^(?::[^#\n;]+)/i,/^(?::)/i,/^(?:$)/i,/^(?:.)/i],conditions:{acc_descr_multiline:{rules:[6,7],inclusive:!1},acc_descr:{rules:[4],inclusive:!1},acc_title:{rules:[2],inclusive:!1},callbackargs:{rules:[21,22],inclusive:!1},callbackname:{rules:[18,19,20],inclusive:!1},href:{rules:[15,16],inclusive:!1},click:{rules:[24,25],inclusive:!1},INITIAL:{rules:[0,1,3,5,8,9,10,11,12,13,14,17,23,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52],inclusive:!0}}};return C}();w.lexer=_;function k(){this.yy={}}return c(k,"Parser"),k.prototype=w,w.Parser=k,new k}();Mt.parser=Mt;var rr=Mt;U.extend(Ke);U.extend($e);U.extend(er);var te={friday:5,saturday:6},tt="",Wt="",Vt=void 0,zt="",ht=[],mt=[],Ot=new Map,Nt=[],_t=[],ut="",Pt="",ce=["active","done","crit","milestone"],Rt=[],kt=!1,Bt=!1,Ht="sunday",Dt="saturday",At=0,nr=c(function(){Nt=[],_t=[],ut="",Rt=[],Tt=0,Lt=void 0,bt=void 0,H=[],tt="",Wt="",Pt="",Vt=void 0,zt="",ht=[],mt=[],kt=!1,Bt=!1,At=0,Ot=new Map,De(),Ht="sunday",Dt="saturday"},"clear"),ir=c(function(t){Wt=t},"setAxisFormat"),sr=c(function(){return Wt},"getAxisFormat"),ar=c(function(t){Vt=t},"setTickInterval"),or=c(function(){return Vt},"getTickInterval"),cr=c(function(t){zt=t},"setTodayMarker"),lr=c(function(){return zt},"getTodayMarker"),ur=c(function(t){tt=t},"setDateFormat"),dr=c(function(){kt=!0},"enableInclusiveEndDates"),fr=c(function(){return kt},"endDatesAreInclusive"),hr=c(function(){Bt=!0},"enableTopAxis"),mr=c(function(){return Bt},"topAxisEnabled"),kr=c(function(t){Pt=t},"setDisplayMode"),yr=c(function(){return Pt},"getDisplayMode"),gr=c(function(){return tt},"getDateFormat"),pr=c(function(t){ht=t.toLowerCase().split(/[\s,]+/)},"setIncludes"),vr=c(function(){return ht},"getIncludes"),xr=c(function(t){mt=t.toLowerCase().split(/[\s,]+/)},"setExcludes"),Tr=c(function(){return mt},"getExcludes"),br=c(function(){return Ot},"getLinks"),wr=c(function(t){ut=t,Nt.push(t)},"addSection"),_r=c(function(){return Nt},"getSections"),Dr=c(function(){let t=ee();const e=10;let r=0;for(;!t&&r<e;)t=ee(),r++;return _t=H,_t},"getTasks"),le=c(function(t,e,r,n){return n.includes(t.format(e.trim()))?!1:r.includes("weekends")&&(t.isoWeekday()===te[Dt]||t.isoWeekday()===te[Dt]+1)||r.includes(t.format("dddd").toLowerCase())?!0:r.includes(t.format(e.trim()))},"isInvalidDate"),Sr=c(function(t){Ht=t},"setWeekday"),Cr=c(function(){return Ht},"getWeekday"),Er=c(function(t){Dt=t},"setWeekend"),ue=c(function(t,e,r,n){if(!r.length||t.manualEndTime)return;let i;t.startTime instanceof Date?i=U(t.startTime):i=U(t.startTime,e,!0),i=i.add(1,"d");let m;t.endTime instanceof Date?m=U(t.endTime):m=U(t.endTime,e,!0);const[d,g]=Mr(i,m,e,r,n);t.endTime=d.toDate(),t.renderEndTime=g},"checkTaskDates"),Mr=c(function(t,e,r,n,i){let m=!1,d=null;for(;t<=e;)m||(d=e.toDate()),m=le(t,r,n,i),m&&(e=e.add(1,"d")),t=t.add(1,"d");return[e,d]},"fixTaskDates"),It=c(function(t,e,r){r=r.trim();const i=/^after\s+(?<ids>[\d\w- ]+)/.exec(r);if(i!==null){let d=null;for(const x of i.groups.ids.split(" ")){let v=it(x);v!==void 0&&(!d||v.endTime>d.endTime)&&(d=v)}if(d)return d.endTime;const g=new Date;return g.setHours(0,0,0,0),g}let m=U(r,e.trim(),!0);if(m.isValid())return m.toDate();{wt.debug("Invalid date:"+r),wt.debug("With date format:"+e.trim());const d=new Date(r);if(d===void 0||isNaN(d.getTime())||d.getFullYear()<-1e4||d.getFullYear()>1e4)throw new Error("Invalid date:"+r);return d}},"getStartDate"),de=c(function(t){const e=/^(\d+(?:\.\d+)?)([Mdhmswy]|ms)$/.exec(t.trim());return e!==null?[Number.parseFloat(e[1]),e[2]]:[NaN,"ms"]},"parseDuration"),fe=c(function(t,e,r,n=!1){r=r.trim();const m=/^until\s+(?<ids>[\d\w- ]+)/.exec(r);if(m!==null){let y=null;for(const M of m.groups.ids.split(" ")){let T=it(M);T!==void 0&&(!y||T.startTime<y.startTime)&&(y=T)}if(y)return y.startTime;const D=new Date;return D.setHours(0,0,0,0),D}let d=U(r,e.trim(),!0);if(d.isValid())return n&&(d=d.add(1,"d")),d.toDate();let g=U(t);const[x,v]=de(r);if(!Number.isNaN(x)){const y=g.add(x,v);y.isValid()&&(g=y)}return g.toDate()},"getEndDate"),Tt=0,lt=c(function(t){return t===void 0?(Tt=Tt+1,"task"+Tt):t},"parseId"),Ar=c(function(t,e){let r;e.substr(0,1)===":"?r=e.substr(1,e.length):r=e;const n=r.split(","),i={};Gt(n,i,ce);for(let d=0;d<n.length;d++)n[d]=n[d].trim();let m="";switch(n.length){case 1:i.id=lt(),i.startTime=t.endTime,m=n[0];break;case 2:i.id=lt(),i.startTime=It(void 0,tt,n[0]),m=n[1];break;case 3:i.id=lt(n[0]),i.startTime=It(void 0,tt,n[1]),m=n[2];break}return m&&(i.endTime=fe(i.startTime,tt,m,kt),i.manualEndTime=U(m,"YYYY-MM-DD",!0).isValid(),ue(i,tt,mt,ht)),i},"compileData"),Ir=c(function(t,e){let r;e.substr(0,1)===":"?r=e.substr(1,e.length):r=e;const n=r.split(","),i={};Gt(n,i,ce);for(let m=0;m<n.length;m++)n[m]=n[m].trim();switch(n.length){case 1:i.id=lt(),i.startTime={type:"prevTaskEnd",id:t},i.endTime={data:n[0]};break;case 2:i.id=lt(),i.startTime={type:"getStartDate",startData:n[0]},i.endTime={data:n[1]};break;case 3:i.id=lt(n[0]),i.startTime={type:"getStartDate",startData:n[1]},i.endTime={data:n[2]};break}return i},"parseData"),Lt,bt,H=[],he={},Lr=c(function(t,e){const r={section:ut,type:ut,processed:!1,manualEndTime:!1,renderEndTime:null,raw:{data:e},task:t,classes:[]},n=Ir(bt,e);r.raw.startTime=n.startTime,r.raw.endTime=n.endTime,r.id=n.id,r.prevTaskId=bt,r.active=n.active,r.done=n.done,r.crit=n.crit,r.milestone=n.milestone,r.order=At,At++;const i=H.push(r);bt=r.id,he[r.id]=i-1},"addTask"),it=c(function(t){const e=he[t];return H[e]},"findTaskById"),Fr=c(function(t,e){const r={section:ut,type:ut,description:t,task:t,classes:[]},n=Ar(Lt,e);r.startTime=n.startTime,r.endTime=n.endTime,r.id=n.id,r.active=n.active,r.done=n.done,r.crit=n.crit,r.milestone=n.milestone,Lt=r,_t.push(r)},"addTaskOrg"),ee=c(function(){const t=c(function(r){const n=H[r];let i="";switch(H[r].raw.startTime.type){case"prevTaskEnd":{const m=it(n.prevTaskId);n.startTime=m.endTime;break}case"getStartDate":i=It(void 0,tt,H[r].raw.startTime.startData),i&&(H[r].startTime=i);break}return H[r].startTime&&(H[r].endTime=fe(H[r].startTime,tt,H[r].raw.endTime.data,kt),H[r].endTime&&(H[r].processed=!0,H[r].manualEndTime=U(H[r].raw.endTime.data,"YYYY-MM-DD",!0).isValid(),ue(H[r],tt,mt,ht))),H[r].processed},"compileTask");let e=!0;for(const[r,n]of H.entries())t(r),e=e&&n.processed;return e},"compileTasks"),Yr=c(function(t,e){let r=e;ct().securityLevel!=="loose"&&(r=_e(e)),t.split(",").forEach(function(n){it(n)!==void 0&&(ke(n,()=>{window.open(r,"_self")}),Ot.set(n,r))}),me(t,"clickable")},"setLink"),me=c(function(t,e){t.split(",").forEach(function(r){let n=it(r);n!==void 0&&n.classes.push(e)})},"setClass"),Wr=c(function(t,e,r){if(ct().securityLevel!=="loose"||e===void 0)return;let n=[];if(typeof r=="string"){n=r.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);for(let m=0;m<n.length;m++){let d=n[m].trim();d.startsWith('"')&&d.endsWith('"')&&(d=d.substr(1,d.length-2)),n[m]=d}}n.length===0&&n.push(t),it(t)!==void 0&&ke(t,()=>{Se.runFunc(e,...n)})},"setClickFun"),ke=c(function(t,e){Rt.push(function(){const r=document.querySelector(`[id="${t}"]`);r!==null&&r.addEventListener("click",function(){e()})},function(){const r=document.querySelector(`[id="${t}-text"]`);r!==null&&r.addEventListener("click",function(){e()})})},"pushFun"),Vr=c(function(t,e,r){t.split(",").forEach(function(n){Wr(n,e,r)}),me(t,"clickable")},"setClickEvent"),zr=c(function(t){Rt.forEach(function(e){e(t)})},"bindFunctions"),Or={getConfig:c(()=>ct().gantt,"getConfig"),clear:nr,setDateFormat:ur,getDateFormat:gr,enableInclusiveEndDates:dr,endDatesAreInclusive:fr,enableTopAxis:hr,topAxisEnabled:mr,setAxisFormat:ir,getAxisFormat:sr,setTickInterval:ar,getTickInterval:or,setTodayMarker:cr,getTodayMarker:lr,setAccTitle:Te,getAccTitle:xe,setDiagramTitle:ve,getDiagramTitle:pe,setDisplayMode:kr,getDisplayMode:yr,setAccDescription:ge,getAccDescription:ye,addSection:wr,getSections:_r,getTasks:Dr,addTask:Lr,findTaskById:it,addTaskOrg:Fr,setIncludes:pr,getIncludes:vr,setExcludes:xr,getExcludes:Tr,setClickEvent:Vr,setLink:Yr,getLinks:br,bindFunctions:zr,parseDuration:de,isInvalidDate:le,setWeekday:Sr,getWeekday:Cr,setWeekend:Er};function Gt(t,e,r){let n=!0;for(;n;)n=!1,r.forEach(function(i){const m="^\\s*"+i+"\\s*$",d=new RegExp(m);t[0].match(d)&&(e[i]=!0,t.shift(1),n=!0)})}c(Gt,"getTaskTags");var Nr=c(function(){wt.debug("Something is calling, setConf, remove the call")},"setConf"),re={monday:Ve,tuesday:We,wednesday:Ye,thursday:Fe,friday:Le,saturday:Ie,sunday:Ae},Pr=c((t,e)=>{let r=[...t].map(()=>-1/0),n=[...t].sort((m,d)=>m.startTime-d.startTime||m.order-d.order),i=0;for(const m of n)for(let d=0;d<r.length;d++)if(m.startTime>=r[d]){r[d]=m.endTime,m.order=d+e,d>i&&(i=d);break}return i},"getMaxIntersections"),et,Rr=c(function(t,e,r,n){const i=ct().gantt,m=ct().securityLevel;let d;m==="sandbox"&&(d=gt("#i"+e));const g=m==="sandbox"?gt(d.nodes()[0].contentDocument.body):gt("body"),x=m==="sandbox"?d.nodes()[0].contentDocument:document,v=x.getElementById(e);et=v.parentElement.offsetWidth,et===void 0&&(et=1200),i.useWidth!==void 0&&(et=i.useWidth);const y=n.db.getTasks();let D=[];for(const p of y)D.push(p.type);D=O(D);const M={};let T=2*i.topPadding;if(n.db.getDisplayMode()==="compact"||i.displayMode==="compact"){const p={};for(const w of y)p[w.section]===void 0?p[w.section]=[w]:p[w.section].push(w);let S=0;for(const w of Object.keys(p)){const _=Pr(p[w],S)+1;S+=_,T+=_*(i.barHeight+i.barGap),M[w]=_}}else{T+=y.length*(i.barHeight+i.barGap);for(const p of D)M[p]=y.filter(S=>S.type===p).length}v.setAttribute("viewBox","0 0 "+et+" "+T);const G=g.select(`[id="${e}"]`),L=Ce().domain([Re(y,function(p){return p.startTime}),Pe(y,function(p){return p.endTime})]).rangeRound([0,et-i.leftPadding-i.rightPadding]);function b(p,S){const w=p.startTime,_=S.startTime;let k=0;return w>_?k=1:w<_&&(k=-1),k}c(b,"taskCompare"),y.sort(b),A(y,et,T),be(G,T,et,i.useMaxWidth),G.append("text").text(n.db.getDiagramTitle()).attr("x",et/2).attr("y",i.titleTopMargin).attr("class","titleText");function A(p,S,w){const _=i.barHeight,k=_+i.barGap,C=i.topPadding,o=i.leftPadding,l=Ee().domain([0,D.length]).range(["#00B9FA","#F95002"]).interpolate(Me);Y(k,C,o,S,w,p,n.db.getExcludes(),n.db.getIncludes()),R(o,C,S,w),F(p,k,C,o,_,l,S),P(k,C),j(o,C,S,w)}c(A,"makeGantt");function F(p,S,w,_,k,C,o){const h=[...new Set(p.map(u=>u.order))].map(u=>p.find(s=>s.order===u));G.append("g").selectAll("rect").data(h).enter().append("rect").attr("x",0).attr("y",function(u,s){return s=u.order,s*S+w-2}).attr("width",function(){return o-i.rightPadding/2}).attr("height",S).attr("class",function(u){for(const[s,W]of D.entries())if(u.type===W)return"section section"+s%i.numberSectionStyles;return"section section0"});const f=G.append("g").selectAll("rect").data(p).enter(),E=n.db.getLinks();if(f.append("rect").attr("id",function(u){return u.id}).attr("rx",3).attr("ry",3).attr("x",function(u){return u.milestone?L(u.startTime)+_+.5*(L(u.endTime)-L(u.startTime))-.5*k:L(u.startTime)+_}).attr("y",function(u,s){return s=u.order,s*S+w}).attr("width",function(u){return u.milestone?k:L(u.renderEndTime||u.endTime)-L(u.startTime)}).attr("height",k).attr("transform-origin",function(u,s){return s=u.order,(L(u.startTime)+_+.5*(L(u.endTime)-L(u.startTime))).toString()+"px "+(s*S+w+.5*k).toString()+"px"}).attr("class",function(u){const s="task";let W="";u.classes.length>0&&(W=u.classes.join(" "));let I=0;for(const[X,z]of D.entries())u.type===z&&(I=X%i.numberSectionStyles);let V="";return u.active?u.crit?V+=" activeCrit":V=" active":u.done?u.crit?V=" doneCrit":V=" done":u.crit&&(V+=" crit"),V.length===0&&(V=" task"),u.milestone&&(V=" milestone "+V),V+=I,V+=" "+W,s+V}),f.append("text").attr("id",function(u){return u.id+"-text"}).text(function(u){return u.task}).attr("font-size",i.fontSize).attr("x",function(u){let s=L(u.startTime),W=L(u.renderEndTime||u.endTime);u.milestone&&(s+=.5*(L(u.endTime)-L(u.startTime))-.5*k),u.milestone&&(W=s+k);const I=this.getBBox().width;return I>W-s?W+I+1.5*i.leftPadding>o?s+_-5:W+_+5:(W-s)/2+s+_}).attr("y",function(u,s){return s=u.order,s*S+i.barHeight/2+(i.fontSize/2-2)+w}).attr("text-height",k).attr("class",function(u){const s=L(u.startTime);let W=L(u.endTime);u.milestone&&(W=s+k);const I=this.getBBox().width;let V="";u.classes.length>0&&(V=u.classes.join(" "));let X=0;for(const[N,K]of D.entries())u.type===K&&(X=N%i.numberSectionStyles);let z="";return u.active&&(u.crit?z="activeCritText"+X:z="activeText"+X),u.done?u.crit?z=z+" doneCritText"+X:z=z+" doneText"+X:u.crit&&(z=z+" critText"+X),u.milestone&&(z+=" milestoneText"),I>W-s?W+I+1.5*i.leftPadding>o?V+" taskTextOutsideLeft taskTextOutside"+X+" "+z:V+" taskTextOutsideRight taskTextOutside"+X+" "+z+" width-"+I:V+" taskText taskText"+X+" "+z+" width-"+I}),ct().securityLevel==="sandbox"){let u;u=gt("#i"+e);const s=u.nodes()[0].contentDocument;f.filter(function(W){return E.has(W.id)}).each(function(W){var I=s.querySelector("#"+W.id),V=s.querySelector("#"+W.id+"-text");const X=I.parentNode;var z=s.createElement("a");z.setAttribute("xlink:href",E.get(W.id)),z.setAttribute("target","_top"),X.appendChild(z),z.appendChild(I),z.appendChild(V)})}}c(F,"drawRects");function Y(p,S,w,_,k,C,o,l){if(o.length===0&&l.length===0)return;let h,f;for(const{startTime:I,endTime:V}of C)(h===void 0||I<h)&&(h=I),(f===void 0||V>f)&&(f=V);if(!h||!f)return;if(U(f).diff(U(h),"year")>5){wt.warn("The difference between the min and max time is more than 5 years. This will cause performance issues. Skipping drawing exclude days.");return}const E=n.db.getDateFormat(),a=[];let u=null,s=U(h);for(;s.valueOf()<=f;)n.db.isInvalidDate(s,E,o,l)?u?u.end=s:u={start:s,end:s}:u&&(a.push(u),u=null),s=s.add(1,"d");G.append("g").selectAll("rect").data(a).enter().append("rect").attr("id",function(I){return"exclude-"+I.start.format("YYYY-MM-DD")}).attr("x",function(I){return L(I.start)+w}).attr("y",i.gridLineStartPadding).attr("width",function(I){const V=I.end.add(1,"day");return L(V)-L(I.start)}).attr("height",k-S-i.gridLineStartPadding).attr("transform-origin",function(I,V){return(L(I.start)+w+.5*(L(I.end)-L(I.start))).toString()+"px "+(V*p+.5*k).toString()+"px"}).attr("class","exclude-range")}c(Y,"drawExcludeDays");function R(p,S,w,_){let k=Ze(L).tickSize(-_+S+i.gridLineStartPadding).tickFormat(Xt(n.db.getAxisFormat()||i.axisFormat||"%Y-%m-%d"));const o=/^([1-9]\d*)(millisecond|second|minute|hour|day|week|month)$/.exec(n.db.getTickInterval()||i.tickInterval);if(o!==null){const l=o[1],h=o[2],f=n.db.getWeekday()||i.weekday;switch(h){case"millisecond":k.ticks(Jt.every(l));break;case"second":k.ticks(Kt.every(l));break;case"minute":k.ticks(Qt.every(l));break;case"hour":k.ticks(Zt.every(l));break;case"day":k.ticks(Ut.every(l));break;case"week":k.ticks(re[f].every(l));break;case"month":k.ticks(qt.every(l));break}}if(G.append("g").attr("class","grid").attr("transform","translate("+p+", "+(_-50)+")").call(k).selectAll("text").style("text-anchor","middle").attr("fill","#000").attr("stroke","none").attr("font-size",10).attr("dy","1em"),n.db.topAxisEnabled()||i.topAxis){let l=Ue(L).tickSize(-_+S+i.gridLineStartPadding).tickFormat(Xt(n.db.getAxisFormat()||i.axisFormat||"%Y-%m-%d"));if(o!==null){const h=o[1],f=o[2],E=n.db.getWeekday()||i.weekday;switch(f){case"millisecond":l.ticks(Jt.every(h));break;case"second":l.ticks(Kt.every(h));break;case"minute":l.ticks(Qt.every(h));break;case"hour":l.ticks(Zt.every(h));break;case"day":l.ticks(Ut.every(h));break;case"week":l.ticks(re[E].every(h));break;case"month":l.ticks(qt.every(h));break}}G.append("g").attr("class","grid").attr("transform","translate("+p+", "+S+")").call(l).selectAll("text").style("text-anchor","middle").attr("fill","#000").attr("stroke","none").attr("font-size",10)}}c(R,"makeGrid");function P(p,S){let w=0;const _=Object.keys(M).map(k=>[k,M[k]]);G.append("g").selectAll("text").data(_).enter().append(function(k){const C=k[0].split(we.lineBreakRegex),o=-(C.length-1)/2,l=x.createElementNS("http://www.w3.org/2000/svg","text");l.setAttribute("dy",o+"em");for(const[h,f]of C.entries()){const E=x.createElementNS("http://www.w3.org/2000/svg","tspan");E.setAttribute("alignment-baseline","central"),E.setAttribute("x","10"),h>0&&E.setAttribute("dy","1em"),E.textContent=f,l.appendChild(E)}return l}).attr("x",10).attr("y",function(k,C){if(C>0)for(let o=0;o<C;o++)return w+=_[C-1][1],k[1]*p/2+w*p+S;else return k[1]*p/2+S}).attr("font-size",i.sectionFontSize).attr("class",function(k){for(const[C,o]of D.entries())if(k[0]===o)return"sectionTitle sectionTitle"+C%i.numberSectionStyles;return"sectionTitle"})}c(P,"vertLabels");function j(p,S,w,_){const k=n.db.getTodayMarker();if(k==="off")return;const C=G.append("g").attr("class","today"),o=new Date,l=C.append("line");l.attr("x1",L(o)+p).attr("x2",L(o)+p).attr("y1",i.titleTopMargin).attr("y2",_-i.titleTopMargin).attr("class","today"),k!==""&&l.attr("style",k.replace(/,/g,";"))}c(j,"drawToday");function O(p){const S={},w=[];for(let _=0,k=p.length;_<k;++_)Object.prototype.hasOwnProperty.call(S,p[_])||(S[p[_]]=!0,w.push(p[_]));return w}c(O,"checkUnique")},"draw"),Br={setConf:Nr,draw:Rr},Hr=c(t=>`
  .mermaid-main-font {
    font-family: var(--mermaid-font-family, "trebuchet ms", verdana, arial, sans-serif);
  }

  .exclude-range {
    fill: ${t.excludeBkgColor};
  }

  .section {
    stroke: none;
    opacity: 0.2;
  }

  .section0 {
    fill: ${t.sectionBkgColor};
  }

  .section2 {
    fill: ${t.sectionBkgColor2};
  }

  .section1,
  .section3 {
    fill: ${t.altSectionBkgColor};
    opacity: 0.2;
  }

  .sectionTitle0 {
    fill: ${t.titleColor};
  }

  .sectionTitle1 {
    fill: ${t.titleColor};
  }

  .sectionTitle2 {
    fill: ${t.titleColor};
  }

  .sectionTitle3 {
    fill: ${t.titleColor};
  }

  .sectionTitle {
    text-anchor: start;
    font-family: var(--mermaid-font-family, "trebuchet ms", verdana, arial, sans-serif);
  }


  /* Grid and axis */

  .grid .tick {
    stroke: ${t.gridColor};
    opacity: 0.8;
    shape-rendering: crispEdges;
  }

  .grid .tick text {
    font-family: ${t.fontFamily};
    fill: ${t.textColor};
  }

  .grid path {
    stroke-width: 0;
  }


  /* Today line */

  .today {
    fill: none;
    stroke: ${t.todayLineColor};
    stroke-width: 2px;
  }


  /* Task styling */

  /* Default task */

  .task {
    stroke-width: 2;
  }

  .taskText {
    text-anchor: middle;
    font-family: var(--mermaid-font-family, "trebuchet ms", verdana, arial, sans-serif);
  }

  .taskTextOutsideRight {
    fill: ${t.taskTextDarkColor};
    text-anchor: start;
    font-family: var(--mermaid-font-family, "trebuchet ms", verdana, arial, sans-serif);
  }

  .taskTextOutsideLeft {
    fill: ${t.taskTextDarkColor};
    text-anchor: end;
  }


  /* Special case clickable */

  .task.clickable {
    cursor: pointer;
  }

  .taskText.clickable {
    cursor: pointer;
    fill: ${t.taskTextClickableColor} !important;
    font-weight: bold;
  }

  .taskTextOutsideLeft.clickable {
    cursor: pointer;
    fill: ${t.taskTextClickableColor} !important;
    font-weight: bold;
  }

  .taskTextOutsideRight.clickable {
    cursor: pointer;
    fill: ${t.taskTextClickableColor} !important;
    font-weight: bold;
  }


  /* Specific task settings for the sections*/

  .taskText0,
  .taskText1,
  .taskText2,
  .taskText3 {
    fill: ${t.taskTextColor};
  }

  .task0,
  .task1,
  .task2,
  .task3 {
    fill: ${t.taskBkgColor};
    stroke: ${t.taskBorderColor};
  }

  .taskTextOutside0,
  .taskTextOutside2
  {
    fill: ${t.taskTextOutsideColor};
  }

  .taskTextOutside1,
  .taskTextOutside3 {
    fill: ${t.taskTextOutsideColor};
  }


  /* Active task */

  .active0,
  .active1,
  .active2,
  .active3 {
    fill: ${t.activeTaskBkgColor};
    stroke: ${t.activeTaskBorderColor};
  }

  .activeText0,
  .activeText1,
  .activeText2,
  .activeText3 {
    fill: ${t.taskTextDarkColor} !important;
  }


  /* Completed task */

  .done0,
  .done1,
  .done2,
  .done3 {
    stroke: ${t.doneTaskBorderColor};
    fill: ${t.doneTaskBkgColor};
    stroke-width: 2;
  }

  .doneText0,
  .doneText1,
  .doneText2,
  .doneText3 {
    fill: ${t.taskTextDarkColor} !important;
  }


  /* Tasks on the critical line */

  .crit0,
  .crit1,
  .crit2,
  .crit3 {
    stroke: ${t.critBorderColor};
    fill: ${t.critBkgColor};
    stroke-width: 2;
  }

  .activeCrit0,
  .activeCrit1,
  .activeCrit2,
  .activeCrit3 {
    stroke: ${t.critBorderColor};
    fill: ${t.activeTaskBkgColor};
    stroke-width: 2;
  }

  .doneCrit0,
  .doneCrit1,
  .doneCrit2,
  .doneCrit3 {
    stroke: ${t.critBorderColor};
    fill: ${t.doneTaskBkgColor};
    stroke-width: 2;
    cursor: pointer;
    shape-rendering: crispEdges;
  }

  .milestone {
    transform: rotate(45deg) scale(0.8,0.8);
  }

  .milestoneText {
    font-style: italic;
  }
  .doneCritText0,
  .doneCritText1,
  .doneCritText2,
  .doneCritText3 {
    fill: ${t.taskTextDarkColor} !important;
  }

  .activeCritText0,
  .activeCritText1,
  .activeCritText2,
  .activeCritText3 {
    fill: ${t.taskTextDarkColor} !important;
  }

  .titleText {
    text-anchor: middle;
    font-size: 18px;
    fill: ${t.titleColor||t.textColor};
    font-family: var(--mermaid-font-family, "trebuchet ms", verdana, arial, sans-serif);
  }
`,"getStyles"),Gr=Hr,qr={parser:rr,db:Or,renderer:Br,styles:Gr};export{qr as diagram};
