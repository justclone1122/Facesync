// Original illustrated characters, drawn at program resolution.
window.MimicArt = (() => {
  const palettes = {
    nova: {bg:'#211438',glow:'#8746bd',grid:'#ad73e0',hair:'#241934',hairHi:'#654485',skin:'#dca083',shade:'#a85e59',light:'#f4c3a5',coat:'#373052',trim:'#8063ae',eye:'#7150a0'},
    ember:{bg:'#301825',glow:'#b74b63',grid:'#ef8293',hair:'#44212c',hairHi:'#a34c46',skin:'#b8795e',shade:'#814634',light:'#e7a984',coat:'#592c3e',trim:'#bd6570',eye:'#75432e'},
    sage: {bg:'#142c30',glow:'#348f83',grid:'#75c9ae',hair:'#1e3035',hairHi:'#42706b',skin:'#a96e55',shade:'#754434',light:'#d89e7b',coat:'#264748',trim:'#559486',eye:'#456e54'}
  };
  function draw(ctx, name='nova', pose={}) {
    const p=palettes[name] || palettes.nova;
    const path=(d,fill,stroke,width=1)=>{const a=new Path2D(d);if(fill){ctx.fillStyle=fill;ctx.fill(a)}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke(a)}};
    const ellipse=(x,y,rx,ry,color)=>{ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()};
    const gradient=(x,y,X,Y,stops)=>{const g=ctx.createLinearGradient(x,y,X,Y);stops.forEach(([n,c])=>g.addColorStop(n,c));return g};
    ctx.save();ctx.clearRect(0,0,960,540);
    const bg=ctx.createRadialGradient(480,220,35,480,240,560);bg.addColorStop(0,p.glow);bg.addColorStop(.55,p.bg);bg.addColorStop(1,'#110f1b');ctx.fillStyle=bg;ctx.fillRect(0,0,960,540);
    ctx.save();ctx.globalAlpha=.17;ctx.strokeStyle=p.grid;ctx.lineWidth=1;
    for(let x=-360;x<1350;x+=45){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x-240,540);ctx.stroke()}
    for(let y=0;y<540;y+=34){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(960,y);ctx.stroke()}
    ctx.restore();
    ctx.save();ctx.translate(480,245);
    for(const r of [174,191,222,228]){ctx.beginPath();ctx.ellipse(0,0,r,r*.83,0,0,Math.PI*2);ctx.strokeStyle=p.grid;ctx.globalAlpha=r===191?.52:.25;ctx.lineWidth=r===191?2:1;ctx.stroke()}
    ctx.globalAlpha=.55;
    for(let i=0;i<60;i++){const a=i*Math.PI/30;ctx.beginPath();ctx.moveTo(Math.cos(a)*228,Math.sin(a)*189);ctx.lineTo(Math.cos(a)*(i%5===0?237:232),Math.sin(a)*(i%5===0?197:193));ctx.strokeStyle=p.grid;ctx.stroke()}
    ctx.restore();
    // Tiny points and framing marks.
    ctx.save();ctx.globalAlpha=.65;
    for(const [x,y,r] of [[104,110,2],[182,363,2],[780,116,2],[857,291,2],[257,82,1],[725,390,1],[82,410,1],[878,78,1]])ellipse(x,y,r,r,p.grid);
    ctx.restore();
    // Shoulders and jacket.
    path('M 232 540 Q 240 481 300 455 L 384 418 L 418 393 L 543 393 L 580 418 L 660 452 Q 719 477 734 540 Z',gradient(255,420,700,570,[[0,p.trim],[.28,p.coat],[.72,'#242133'],[1,p.coat]]),'#201b2b',3);
    path('M 266 540 Q 278 491 344 456 L 394 427 L 420 455 L 389 540 Z',p.coat);
    path('M 694 540 Q 684 490 617 456 L 565 427 L 540 455 L 572 540 Z','#29253b');
    path('M 418 337 L 405 427 Q 426 467 480 473 Q 530 466 555 426 L 542 337 Z',gradient(405,390,550,458,[[0,p.shade],[.5,p.skin],[1,p.shade]]),'#593d46',2);
    path('M 410 408 Q 477 453 550 405 L 548 421 Q 483 461 410 426 Z',p.shade);
    path('M 398 410 Q 386 431 368 445 L 411 501 L 454 469 Q 418 453 398 410 Z',gradient(370,420,440,500,[[0,p.trim],[1,p.coat]]),'#221c30',3);
    path('M 558 410 Q 577 432 594 445 L 548 501 L 507 469 Q 543 451 558 410 Z',gradient(555,420,600,500,[[0,p.trim],[1,p.coat]]),'#221c30',3);
    path('M 445 466 Q 478 482 513 466 L 535 540 L 422 540 Z','#191827');
    path('M 365 448 L 401 507 L 440 483 M 594 448 L 556 507 L 520 483',null,p.trim,2);
    path('M 315 469 Q 341 487 347 540 M 646 468 Q 619 491 613 540',null,'#211d30',3);
    path('M 448 484 L 441 523 M 511 484 L 519 523',null,'#b5a0ce',3);
    ellipse(441,524,3,6,'#b5a0ce');ellipse(519,524,3,6,'#b5a0ce');
    // Head rotates around the base of the neck.
    ctx.save();ctx.translate(480+(pose.x||0),398+(pose.y||0));ctx.rotate(pose.roll||0);ctx.translate(-480,-398);
    path('M 366 249 Q 340 200 360 130 Q 370 70 422 51 Q 479 20 543 50 Q 596 66 610 132 Q 622 190 591 257 L 568 312 L 386 310 Z',gradient(350,70,604,290,[[0,p.hairHi],[.36,p.hair],[1,'#171622']]),'#20192b',3);
    // Ears.
    path('M 381 228 Q 356 212 360 248 Q 364 276 390 283 L 397 244 Z',p.skin,'#754b4c',2);
    path('M 575 228 Q 599 212 596 248 Q 591 276 569 283 L 562 244 Z',p.skin,'#754b4c',2);
    path('M 373 240 Q 367 249 381 261 M 582 240 Q 591 251 576 261',null,p.shade,3);
    // Face planes.
    path('M 386 157 Q 409 113 481 111 Q 550 113 574 155 L 577 239 Q 571 290 545 322 Q 518 356 483 369 Q 454 365 422 338 Q 394 313 383 263 Q 375 212 386 157 Z',gradient(380,150,582,300,[[0,p.shade],[.23,p.skin],[.55,p.light],[.85,p.skin],[1,p.shade]]),'#734a4c',2);
    path('M 386 210 Q 386 273 411 307 Q 430 337 464 354 Q 421 340 402 309 Q 383 278 380 240 Z',p.shade);
    path('M 573 215 Q 573 276 550 309 Q 526 341 500 354 Q 536 344 557 312 Q 579 280 580 243 Z',p.shade);
    path('M 399 258 Q 418 248 438 256 Q 427 274 403 272 Z',p.skin);
    path('M 521 256 Q 544 247 562 256 L 558 270 Q 538 274 521 256 Z',p.skin);
    ctx.save();ctx.globalAlpha=.23;ellipse(417,267,19,7,'#bb5860');ellipse(544,267,19,7,'#bb5860');ctx.restore();
    // Eyebrows.
    path('M 399 209 Q 417 194 445 207 L 451 214 Q 425 205 402 216 Z',p.hair);
    path('M 507 214 Q 526 196 552 204 L 561 213 Q 534 206 510 219 Z',p.hair);
    const blink=Math.max(.06,1-(pose.blink||0)*.94);
    for(const [x,flip] of [[425,1],[535,-1]]){
      ctx.save();ctx.translate(x,232);ctx.scale(flip,blink);
      path('M -24 0 Q -8 -15 9 -9 Q 19 -6 25 1 Q 5 13 -10 9 Q -18 7 -24 0 Z','#f4e1d7','#62434c',2);
      ellipse(1,0,9,10,p.eye);ellipse(1,1,4.5,7,'#211a2b');ellipse(-2,-4,2.7,2.7,'#fff2e2');
      path('M -25 0 Q -8 -16 9 -10 Q 20 -7 25 1',null,p.hair,3);
      ctx.restore();
    }
    path('M 476 222 Q 471 245 464 261 Q 463 269 474 272 Q 483 275 494 269',null,p.shade,3);
    path('M 482 231 Q 481 250 489 259 Q 484 264 476 263',null,p.light,3);
    path('M 465 269 Q 470 265 476 270 M 486 270 Q 491 266 496 268',null,'#874c4d',2);
    const mouth=Math.min(1,pose.mouth||0), smile=pose.smile||0;
    ctx.save();ctx.translate(480,302);ctx.scale(1+smile*.13,1);
    path('M -24 0 Q -11 -7 0 -4 Q 10 -8 24 0 Q 8 5 0 5 Q -12 6 -24 0 Z','#a25b5c');
    if(mouth>.12){path('M -21 0 Q 0 4 21 0 Q 10 '+(6+mouth*20)+' 0 '+(6+mouth*20)+' Q -13 '+(5+mouth*14)+' -21 0 Z','#57303e');if(mouth>.35)path('M -15 2 Q 0 5 15 2 L 11 7 Q 0 9 -11 6 Z','#f0d9ca')}
    else path('M -23 0 Q 0 '+(4+smile*4)+' 23 0',null,'#804650',2);
    path('M -11 11 Q 0 15 12 10',null,p.light,2);ctx.restore();
    // Layered swept hair and fine highlights.
    path('M 375 223 Q 360 188 371 139 Q 375 95 413 68 Q 454 39 507 52 Q 557 53 583 98 Q 609 132 585 218 L 570 235 Q 570 180 550 144 Q 526 154 506 142 Q 461 169 397 172 Q 389 197 385 228 Z',gradient(370,55,590,235,[[0,p.hairHi],[.28,p.hair],[.65,p.hair],[1,'#191725']]),'#20192c',3);
    path('M 384 158 Q 412 90 489 65 Q 441 98 429 138 Q 465 128 504 91 Q 493 125 458 149 Q 419 163 384 167 Z',p.hairHi);
    path('M 402 153 Q 438 99 481 76 Q 457 112 439 133 Q 466 124 492 104 Q 468 142 402 153 Z',p.hair);
    path('M 494 63 Q 543 72 571 122 Q 547 104 523 103 Q 555 127 566 160 Q 548 139 528 132 Q 508 135 494 129 Q 516 106 519 85 Z',p.hair);
    ctx.save();ctx.globalAlpha=.65;
    for(const d of ['M 384 143 Q 407 94 459 73','M 392 151 Q 422 105 466 81','M 414 145 Q 444 113 461 92','M 451 137 Q 480 119 493 96','M 513 72 Q 551 85 568 118','M 530 104 Q 560 119 574 150','M 578 157 Q 585 185 578 208'])path(d,null,p.hairHi,2);
    ctx.restore();
    path('M 373 212 Q 368 226 378 241 L 386 250 L 387 223 Z',p.hair);
    path('M 578 211 Q 586 226 576 243 L 570 252 L 570 226 Z',p.hair);
    ellipse(379,267,4,4,'#ddbb8b');ellipse(580,267,4,4,'#ddbb8b');
    ctx.restore();
    ctx.restore();
  }
  return {draw};
})();
