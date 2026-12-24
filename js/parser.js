// Bible reference detection: turns spoken or typed text into references.
function makeParser(NAMES, BIBLE){
  const LIST=`Genesis:genesis:gen,gn
Exodus:exodus:exod,exo,ex
Leviticus:leviticus:lev,lv
Numbers:numbers:num,nm
Deuteronomy:deuteronomy,deuteronomie:deut,dt
Joshua:joshua:josh,jos
Judges:judges:judg,jdg
Ruth:ruth:rth,ru
*Samuel:samuel:sam,sa,sm
*Kings:kings:kgs,ki,kin
*Chronicles:chronicles:chron,chr
Ezra:ezra:ezr
Nehemiah:nehemiah:neh
Esther:esther:est,esth
Job:job:jb
Psalms:psalm,psalms,psalter,salm,salms:ps,psa,psm,pss
Proverbs:proverbs,proverb:prov,pr,prv
Ecclesiastes:ecclesiastes:eccl,ecc,ec,qoh
Song of Solomon:song of solomon,songs of solomon,song of songs,song of song:song,sos,ss,cant
Isaiah:isaiah:isa,is
Jeremiah:jeremiah:jer,je
Lamentations:lamentations:lam,la
Ezekiel:ezekiel:ezek,eze,ezk
Daniel:daniel:dan,dn
Hosea:hosea:hos,ho
Joel:joel:jl
Amos:amos:am
Obadiah:obadiah:obad,ob
Jonah:jonah:jnh
Micah:micah:mic,mi
Nahum:nahum:nah,na
Habakkuk:habakkuk,habakuk:hab,hb
Zephaniah:zephaniah:zeph,zep
Haggai:haggai:hag,hg
Zechariah:zechariah:zech,zec
Malachi:malachi:mal
Matthew:matthew:matt,mt,mat
Mark:mark:mrk,mk,mr
Luke:luke:lk,luk
+John:john:jn,jhn,joh
Acts:acts,acts of the apostles:act,ac
Romans:romans:rom,ro,rm
*Corinthians:corinthians:cor,co
Galatians:galatians:gal,ga
Ephesians:ephesians:eph,ephes
Philippians:philippians,phillipians,philipians:phil,php,pp
Colossians:colossians:col
*Thessalonians:thessalonians:thess,thes,th
*Timothy:timothy:tim,ti
Titus:titus:tit
Philemon:philemon:philem,phm,phlm
Hebrews:hebrews:heb
James:james:jas,jm
*Peter:peter:pet,pt,pe
Jude:jude:jud
Revelation:revelation,revelations:rev,re,rv`;
  // Book names that are also everyday words or first names: need a clear chapter+verse to fire from speech.
  const COMMON=new Set(['Mark','John','James','Job','Acts','Numbers','Ruth','Jude','Titus','Amos','Joel','Daniel','Luke','Matthew','Peter','Timothy','Esther','Hosea','Jonah','Micah','Ezra','Kings','Samuel','Philemon']);
  // Speech-to-text mishearings of book names ("some 23" for Psalm 23).
  // Format per line: Book:strong aliases|weak aliases. These only ever fire
  // in a reference context (a chapter number must follow, and the usual
  // chapter-only guards apply), so ordinary speech stays ignored. Weak
  // aliases are everyday words: they additionally need a verse, the word
  // "chapter", or to end the phrase. Spoken only — typing stays exact.
  const PHONETIC=`Psalms:|some,sum,sam
Acts:axe|
Romans:romance,roman|
Luke:|look
Mark:marc|
John:|jon
Isaiah:i say a,eye say a,isaia,isiah,izaiah|
Jeremiah:jeremia,jeremi,jerry my a|
Ezekiel:ezekial,ezekial,hezekiel,e zeekiel|
Daniel:danial,danielle|
Hosea:hosiah,osea|
Micah:mika|mica
Nahum:nay hum,nahoom|
Habakkuk:haba cook,habakuk|
Zephaniah:zephania,sephaniah|
Haggai:hag guy,haggay|
Zechariah:zachariah,zekariah|
Malachi:malaki,malachai|
Corinthians:corinthian,corintians,corinthians|
Galatians:galations,galatian|
Ephesians:effesians,ephesian|
Philippians:philipians,phillipians|
Colossians:colossian,colosians|
Thessalonians:thessalonian,thesalonians|
Timothy:timothee|
Philemon:filemon,phileman|
Hebrews:hebrew|
Revelation:revelations|
Genesis:genisis,jenesis|
Exodus:exodous,exidus|
Leviticus:leviticas|
Deuteronomy:deuteronamy,dueteronomy|
Joshua:joshuah|
Judges:judge|
Ruth:|root
Samuel:samual|
Kings:king|
Chronicles:chronical|
Ezra:esra|
Nehemiah:nehemia|
Esther:ester|
Job:|joab
Proverbs:proverb|
Ecclesiastes:eclesiastes|
Lamentations:lamentation|
Obadiah:obadia|
Jonah:jona|
Matthew:mathew|
Jude:judah|
Titus:tight us|`;
  const spoken={}, typed={}, byName={};
  for(const line of LIST.split('\n')){
    let [name,sp,ab]=line.split(':');
    let kind='plain';
    if(name[0]==='*'){kind='num';name=name.slice(1)} else if(name[0]==='+'){kind='both';name=name.slice(1)}
    const info={name,kind};
    byName[name]=info;
    for(const a of sp.split(',')) spoken[a]=info, typed[a]=info;
    for(const a of ab.split(',')) typed[a]=info;
  }
  for(const line of PHONETIC.split('\n')){
    const [name,rest]=line.split(':'); const [strong,weak]=(rest||'').split('|');
    const base=byName[name]; if(!base)continue;
    for(const a of (strong||'').split(',').filter(Boolean))
      if(!spoken[a])spoken[a]={name,kind:base.kind,alias:true};
    for(const a of (weak||'').split(',').filter(Boolean))
      if(!spoken[a])spoken[a]={name,kind:base.kind,alias:true,weak:true};
  }
  const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const alt=o=>Object.keys(o).sort((a,b)=>b.length-a.length).map(esc).join('|');
  const tail=String.raw`(?:\s+(?:chapter\s+)?(\d{1,3}))?(?:\s*(?:verse|\s)\s*(\d{1,3}))?(?:\s+(?:to|through|thru|and|till|until)\s+(?:verse\s+)?(\d{1,3}))?`;
  const RX={
    spoken:new RegExp(String.raw`(?:\b([123])\s+)?\b(${alt(spoken)})\b`+tail,'g'),
    typed:new RegExp(String.raw`(?:\b([123])\s*)?\b(${alt(typed)})\b`+tail,'g')
  };
  const ONES={zero:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,thirteen:13,fourteen:14,fifteen:15,sixteen:16,seventeen:17,eighteen:18,nineteen:19};
  const TENS={twenty:20,thirty:30,forty:40,fourty:40,fifty:50,sixty:60,seventy:70,eighty:80,ninety:90};
  function words2num(t){
    const tk=t.split(' '),out=[];let cur=null,lt=false;
    const flush=()=>{if(cur!==null){out.push(String(cur));cur=null;lt=false}};
    for(let i=0;i<tk.length;i++){
      const w=tk[i];
      if(w in ONES){const v=ONES[w];
        if(cur===null){cur=v}
        else if(lt&&v>0&&v<10){cur+=v}
        else if(cur>=100&&cur%100===0){cur+=v}
        else {flush();cur=v}
        lt=false;
      } else if(w in TENS){const v=TENS[w];
        if(cur!==null&&cur>=100&&cur%100===0)cur+=v; else {flush();cur=v}
        lt=true;
      } else if(w==='hundred'){cur=(cur===null?1:cur)*100;lt=false}
      else if(w==='and'&&cur!==null&&cur>=100&&cur%100===0&&(tk[i+1] in ONES||tk[i+1] in TENS)){}
      else {flush();out.push(w)}
    }
    flush();return out.join(' ');
  }
  const NUMBASE='samuel|samual|sam|kings|king|kgs|chronicles|chronical|chron|corinthians|corinthian|corintians|cor|thessalonians|thessalonian|thesalonians|thess|timothy|timothee|tim|peter|pet|john|jon|jn';
  function normalize(t){
    t=' '+String(t).toLowerCase()+' ';
    t=t.replace(/[’'`]/g,'').replace(/([a-z])-(?=[a-z])/g,'$1 ');
    t=t.replace(/(\d)\s*[-–—]\s*(\d)/g,'$1 to $2');
    t=t.replace(/(\d)\s*[:.]\s*(\d)/g,'$1 verse $2');
    t=t.replace(/[^a-z0-9 ]/g,' ');
    // Ordinals first: "2nd Timothy" / "3rd John" (also "2ndTim") must keep their number,
    // otherwise splitting digit/letter first turns them into "2 nd" and the book is lost
    // (typed input then silently fell back to the wrong book, e.g. 1 Timothy).
    t=t.replace(/\b([123])(?:st|nd|rd|th)(?=[a-z ])/g,'$1 ');
    t=t.replace(/\b([123])([a-z])/g,'$1 $2');
    t=t.replace(/(\d+)(st|nd|rd|th)\b/g,'$1');
    t=t.replace(/\b(verses|vs|vv|versus|vers|v|vss)\b/g,'verse').replace(/\b(chapters|chap|ch|chaptor)\b/g,'chapter');
    t=t.replace(/\b(\d+) first (\d+)\b/g,'$1 verse $2'); // "psalm 23 first 1" = verse 1
    t=t.replace(/\b(the book of|book of|the gospel of|gospel of|gospel according to|saint|st)\b/g,' ');
    t=t.replace(/\bverse number\b/g,'verse').replace(/\bchapter number\b/g,'chapter');
    t=t.replace(new RegExp(String.raw`\b(first|one|won|fist)\s+(?=(${NUMBASE})\b)`,'g'),'1 ')
       .replace(new RegExp(String.raw`\b(second|two|too|secon)\s+(?=(${NUMBASE})\b)`,'g'),'2 ')
       .replace(new RegExp(String.raw`\b(third|three|thurd)\s+(?=(${NUMBASE})\b)`,'g'),'3 ');
    t=t.replace(/\s+/g,' ');
    t=words2num(t.trim());
    return ' '+t+' ';
  }
  function bookIndex(info,pre,mode){
    if(info.kind==='num'||(info.kind==='both'&&pre)){
      const n=pre||(mode==='typed'?'1':null);
      if(!n)return -1;
      return NAMES.indexOf(n+' '+info.name);
    }
    return NAMES.indexOf(info.name);
  }
  // Returns references found in text, in order. mode: 'spoken' (live speech) or 'typed' (search box).
  function detect(raw,mode='spoken',final=true){
    const t=normalize(raw),res=[];const rx=RX[mode];rx.lastIndex=0;let m;
    while((m=rx.exec(t))){
      const [all,pre,bk,c,v,v2]=m;let info=(mode==='typed'?typed:spoken)[bk];
      if(bk==='sam'&&pre)info={name:'Samuel',kind:'num'}; // "1 sam 3" is Samuel, "sam 23" is Psalm
      if(pre&&info.kind==='plain')continue; // "2nd Genesis" is not a book: never guess
      if(info.alias&&!c)continue; // mishearings only fire with a chapter number after them
      let b=bookIndex(info,pre,mode);
      let preUsed=!!pre&&(info.kind!=='plain');
      if(b<0)continue;
      const chs=BIBLE[b][1];
      let ch=c?+c:null,v1=v?+v:null,ve=v2?+v2:null;
      if(ch===null&&v1!==null&&chs.length===1)ch=1;
      if(ch===null){ if(mode==='typed'){ch=1;v1=1} else continue; }
      if(chs.length===1&&v1===null){v1=ch;ch=1;}
      let chapterOnly=false;
      if(v1===null){
        if(mode==='spoken'){
          const said=/chapter\s+\d+\s*$/.test(all);
          const after=t.slice(m.index+all.length).trim();
          // A chapter alone fires only once the phrase has finished, and
          // (unless "chapter" was actually said) only at the end of the
          // phrase: "we sang psalm 23 today" is a song, not a reading.
          if(!final&&!after)continue;
          if(!said&&after)continue;
          if(!said&&COMMON.has(NAMES[b].replace(/^\d /,'')))continue;
        }
        v1=1;chapterOnly=true;ve=null;
      }
      if(ch<1||ch>chs.length)continue;
      const n=chs[ch-1].length;
      if(v1<1||v1>n)continue;
      if(ve!==null){ if(ve<=v1)ve=null; else ve=Math.min(ve,n,v1+11); }
      const start=m.index+(pre&&!preUsed?m[0].indexOf(bk):0);
      res.push({b,ch,v1,v2:ve,chapterOnly,start,end:m.index+all.length,atEnd:!t.slice(m.index+all.length).trim(),key:b+'.'+ch+'.'+v1+(ve?'-'+ve:''),alias:!!info.alias,heardAs:all.trim()});
    }
    return {norm:t,refs:res};
  }
  // "verse 7" with no book: a verse in the chapter on screen.
  function detectVerseOnly(norm,refs){
    const out=[];const rx=/\bverse\s+(\d{1,3})(?:\s+(?:to|through|thru|and|till|until)\s+(?:verse\s+)?(\d{1,3}))?/g;let m;
    while((m=rx.exec(norm))){
      const s=m.index,e=s+m[0].length;
      if(refs.some(r=>s<r.end&&e>r.start))continue;
      out.push({v1:+m[1],v2:m[2]?+m[2]:null,start:s,end:e,atEnd:!norm.slice(e).trim()});
    }
    return out;
  }
  function label(r){
    const name=NAMES[r.b]==='Psalms'?'Psalm':NAMES[r.b];
    if(BIBLE[r.b][1].length===1)return name+' '+r.v1+(r.v2?'–'+r.v2:'');
    if(r.chapterOnly)return name+' '+r.ch;
    return name+' '+r.ch+':'+r.v1+(r.v2?'–'+r.v2:'');
  }
  return {detect,detectVerseOnly,normalize,label};
}
if(typeof module!=='undefined')module.exports=makeParser;
