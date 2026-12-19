// Ilustraciones locales. Una sola pasada al cambiar de paisaje, sin vídeo en bucle.
(function () {
  const W = 1920, H = 1080, agua = 706;
  const temas = [
    { cielo:['#041324','#115071','#6ec6cc'], sol:[1360,396,83], tono:'#b8f3eb',
      tierra:['#467d94','#29617c','#163e57','#092c41','#061f2d','#03111d'] },
    { cielo:['#030e20','#132e4c','#5b9eb0'], sol:[1290,367,0], tono:'#79dfcc',
      tierra:['#59899b','#487689','#265469','#133147','#092438','#041420'] },
    { cielo:['#07192b','#175172','#8cbfc6'], sol:[1130,311,51], tono:'#c5edfa',
      tierra:['#54869a','#355e71','#234960','#15384c','#092434','#041422'] }
  ];
  function dibujar(canvas, n) {
    const c = canvas.getContext('2d'), t = temas[n], [x,y,r] = t.sol;
    let semilla = 178 + n;
    const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
    const color = (g, tonos) => { tonos.forEach((v, i) => g.addColorStop(i / (tonos.length - 1), v)); return g; };
    const vertical = (a,b,...tonos) => color(c.createLinearGradient(0,a,0,b), tonos);
    function punto(a,b,radio,tono) {
      c.beginPath(); c.arc(a,b,radio,0,Math.PI*2); c.fillStyle = tono; c.fill();
    }
    function halo(a,b,radio,tono) {
      punto(a,b,radio,color(c.createRadialGradient(a,b,0,a,b,radio),[tono,tono.slice(0,7)+'00']));
    }
    function forma(p,tono) {
      c.beginPath(); p.forEach(([a,b]) => c.lineTo(a,b)); c.closePath(); c.fillStyle = tono; c.fill();
    }
    function pino(a,b,alto,tono) {
      const silueta = [[a,b-alto]];
      for (let i = 1; i <= 2; i++) {
        const lado = i === 1 ? 1 : -1;
        const ramas = [];
        for (let j=1; j<=12; j++) {
          const h = j/12, an = lado*alto*(.035+h*.16)*(.7+.45*azar()), v=b-alto+alto*h;
          ramas.push([a+an*.38,v-alto*.13],[a+an*.77,v-alto*.044],
            [a+an*.68,v-alto*.065],[a+an,v-alto*.025],[a+an*.67,v-alto*.038],[a+an*.85,v],[a+an*.32,v-alto*.055]);
        }
        silueta.push(...(i===1 ? ramas : ramas.reverse()));
      }
      forma(silueta,tono);
      c.fillRect(a-alto*.012,b-alto*.25,alto*.024,alto*.33);
    }
    // Perfil de cordillera por subdivisión, para conservar detalle a 1080p.
    function loma(perfil, tono, aspereza, bosque=0) {
      const borde = [];
      function segmento(a,b) {
        if (b[0]-a[0]<4) { borde.push(a); return; }
        const m = [(a[0]+b[0])/2,(a[1]+b[1])/2 + (azar()-.5)*aspereza*Math.pow(b[0]-a[0],.8)];
        segmento(a,m); segmento(m,b);
      }
      for (let i=1; i<perfil.length;i++) segmento(perfil[i-1],perfil[i]);
      forma([...borde,perfil[perfil.length-1],[W,H],[0,H]], tono);
      if (bosque) borde.forEach(([u,v]) => pino(u,v+3,(.18+azar()*.82)*bosque,tono));
    }
    c.fillStyle = vertical(0,agua,...t.cielo);
    c.fillRect(0,0,W,H);
    for (let i=0;i<1400;i++) {
      const a=azar()*W,b=azar()*610, tam=azar()**5*1.7+.4;
      c.globalAlpha = azar()*(1-b/610);
      punto(a,b,tam,'#ecfbff');
      if (tam>1.9) { halo(a,b,12,'#c3f6ff7a'); c.fillRect(a-.4,b-5,1,10); c.fillRect(a-5,b-.4,10,1); }
    }
    c.globalAlpha=1;
    if (n===1) {
      c.globalCompositeOperation='screen';
      for (let u=0;u<W;u+=2) {
        const v=282+96*Math.sin(u/289)+47*Math.sin(u/120), h=248+90*Math.cos(u/73)+azar()*48;
        c.globalAlpha=.27+.17*Math.sin(u/94)+azar()*.11;
        c.fillStyle=vertical(v-h,v+74,'#39d2cb00','#22b79b4f','#50edc5ba','#5cf4caed','#56e3c100');
        c.fillRect(u,v-h,2,h+75);
      }
      c.globalCompositeOperation='source-over'; c.globalAlpha=1;
    } else {
      halo(x,y,r*5,t.tono+'78'); halo(x,y,r*1.9,t.tono+'a0');
      punto(x,y,r,vertical(y-r,y+r,'#f6ffff',t.tono));
      for (let i=0;i<90;i++) {
        const rad=azar()*r*.8, ang=azar()*Math.PI*2;
        punto(x+Math.cos(ang)*rad,y+Math.sin(ang)*rad,r*azar()*.18,'#6db4c312');
      }
    }
    for (let i=0;i<55;i++) {
      const a=azar()*W,b=420+azar()*215;
      c.fillStyle=color(c.createLinearGradient(a-220,0,a+220,0),['#cefffa00','#cefffa16','#cefffa00']);
      c.fillRect(a-220,b,440,azar()*5+1);
    }
    const [lejano,medio,cerca,isla,frente,tinta]=t.tierra;
    if (n===2) {
      loma([[0,415],[342,507],[700,635],[900,710],[1530,733],[1920,556]],medio,.72);
      loma([[0,460],[550,667],[870,738],[1420,654],[1550,615],[1650,620],[1920,484]],isla,.42);
      forma([[1526,620],[1538,459],[1567,459],[1582,620]],'#abd4da');
      forma([[1551,459],[1567,459],[1582,620],[1555,620]],cerca);
      forma([[1526,462],[1526,417],[1552,398],[1578,417],[1578,462]],frente);
      c.fillStyle=t.tono; c.fillRect(1533,424,38,25);
      forma([[1533,424],[712,310],[712,559],[1533,449]],color(c.createLinearGradient(712,0,1533,0),['#ffffff00','#e9fffd61']));
      halo(1552,436,118,'#d0fcf8b0');
    } else {
      loma([[0,440],[555,342],[915,560],[1040,475],[1370,610],[1600,434],[1920,310]],lejano,1.3);
      const pico=n===1? 374:507;
      loma([[0,430],[620,412],[850,598],[1190,pico],[1420,622],[1700,534],[1920,388]],medio,1.1);
      if (n===1) {
        forma([[998,500],[1062,470],[1095,433],[1120,423],[1150,382],[1190,pico-14],[1243,412],[1272,464],[1359,562],[1253,472],[1236,477],[1200,428],[1210,476],[1176,424],[1155,445],[1148,436],[1104,490],[1128,441]],'#8cbac8');
        forma([[1190,pico-14],[1243,412],[1272,464],[1359,562],[1253,472],[1236,477],[1200,428]],'#709caf');
      }
      loma([[0,290],[590,610],[813,568],[1212,694],[1530,580],[1660,603],[1920,439]],cerca,.6,12);
      loma([[0,441],[830,698],[1170,720],[1530,682],[1920,520]],isla,.35,28);
      loma([[0,480],[520,621],[1010,718],[1460,737],[1920,615]],frente,.19,45);
    }
    // Reflejo sobre agua, con ondulaciones horizontales de amplitud creciente.
    for(let v=agua;v<H;v+=2) {
      const h=(v-agua)/(H-agua), delta=(azar()-.5)*(5+42*h);
      c.drawImage(canvas,0,agua-(v-agua)*.93-3,W,2,delta-28,v,W+56,2);
    }
    c.fillStyle=vertical(agua,H,'#0c435777','#03263bc2'); c.fillRect(0,agua,W,H-agua);
    for(let i=0;i<2300;i++) {
      const h=azar(), a=azar()*W, b=agua+h*375;
      c.globalAlpha=(.1+.9*azar())*(1-h*.72);
      c.fillStyle='#91cfcf40'; c.fillRect(a,b,4+azar()*68,h*2+.5);
      if(i<430) {
        c.fillStyle=t.tono+'aa'; c.fillRect(x+(azar()+azar()-1)*(54+160*h)-15,b,azar()*57,h*3+.6);
      }
    }
    c.globalAlpha=1;
    loma([[0,674],[480,825],[910,946],[1300,1120],[1590,954],[1920,851]],frente,.42);
    loma([[0,734],[410,870],[770,966],[1390,1170],[1920,946]],tinta,.25);
    if(n!==2) for(let i=0;i<54;i++){
      const lado=i%2, a=lado?azar()*815:W-azar()*303, h=lado?(815-a)/815:(a-1617)/303;
      pino(a,1100-h*110,(.21+azar()*.75)*h*685+18,tinta);
    }
  }
  window.dibujarPaisaje=dibujar;
})();
