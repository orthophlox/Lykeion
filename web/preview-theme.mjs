// Worker-only stylesheet for the staging design review.
export const design = `
@media screen {
  :root {
    --ui:"KoPubWorld Batang",serif;
    --tint:color-mix(in srgb,var(--accent) 7%,var(--card));
    --lift:0 2px 6px #17130c07;
    --radius:.3rem;
  }
  header { padding-top:1.35rem; }
  .brand { color:var(--fg); font-size:2.1rem; letter-spacing:.15em; }
  .sub { margin:.15rem 0 .8rem; letter-spacing:.16em; }
  header nav { padding:.55rem 0; gap:.4rem; }
  header nav a { flex:1 1 auto; }
  .account-bar { gap:.45rem; padding:.45rem 0; }
  .account-bar:not(:has(.dropdown[open])) { border-bottom:0; }
  button,select,input,textarea,dialog,.dropdown > div { border-radius:var(--radius); }
  button,select,summary,.toolbar,.links,.crumbs,.pager,.account-bar,.reader-step,.badge,.notes,.find,.lead,.overall,.shelf small,.count-line,.tags { font-family:var(--ui); }
  button, select { min-height:2.25rem; }
  header nav a,.account-bar button,.account-bar .dropdown summary,
  .toolbar > :is(a,button),.toolbar > .dropdown > summary,
  :is(.links,.pager,.search-hits,.shelf-control,.shelf-book,.personal-home,.wiki,.reader-step) > a,
  .shelf-head + a,.back-reader,.concept-definition > a,.lead > a,.discover > a {
    display:inline-flex; align-items:center; justify-content:center; gap:.3rem;
    vertical-align:middle; text-align:center; min-height:2.45rem; padding:.42rem .86rem;
    background:var(--card); color:var(--accent); border:1px solid var(--line); border-radius:var(--radius);
    font:700 .875rem/1.35 var(--ui); max-width:100%; text-decoration:none;
  }
  :is(header nav,.toolbar,.links,.pager,.search-hits,.shelf-control,.shelf-book,.personal-home,.wiki,.reader-step) > a:hover,
  .shelf-head + a:hover,.back-reader:hover,.lead > a:hover,button:enabled:hover,.dropdown summary:hover {
    border-color:var(--accent); background:var(--tint); color:var(--accent);
  }
  header nav a[aria-current],#auth button,.overview .toolbar > a:first-child,
  .jump button[type="submit"],.wiki-form button[type="submit"],.reader-bar > button:first-child {
    background:var(--accent); border-color:var(--accent); color:var(--bg);
  }
  a[hidden],button[hidden],.account-bar [hidden],header nav a[hidden] { display:none !important; }
  :is(button,select,a,summary,input,textarea):focus-visible { outline:3px solid var(--accent); outline-offset:3px; }
  .dropdown > div,dialog { border:1px solid var(--line); box-shadow:0 12px 36px #071d1933; padding:.6rem; }
  dialog::backdrop { background:#071d1966; }
  .dropdown > div > a { padding:.6rem .85rem; font-family:var(--ui); }
  .toolbar,main .links,.search-hits,.shelf-control { gap:.45rem; margin-block:.85rem; }
  .toolbar { border:0; padding:0; }
  .reading-tools { display:flex; flex-wrap:wrap; align-items:center; gap:.45rem 1rem; margin:.75rem 0; }
  .reading-tools .toolbar { margin:0; }
  .reading-tools .toolbar:empty { display:none; }
  .research { margin:.4rem 0; padding:.1rem 0; border-block:1px solid var(--line); }
  .pager { padding:.35rem 0; }
  .pager + .notes { margin:.4rem 0 .8rem; }
  .line-heading { display:flex; align-items:center; flex-wrap:wrap; gap:.4rem; margin:.45rem 0; }
  .line-heading i { margin-right:auto; }
  .wiki .dash-section { border-block-start:1px solid var(--line); padding:.9rem 0; margin:0; }
  .wiki .dash-section h2 { display:inline-block; margin:0 .5rem 0 0; }
  .wiki .dash-section p { margin:.35rem 0; }
  button.danger { color:var(--danger); }
  .reader-bar { padding:.45rem; gap:.35rem; border:1px solid var(--line); border-radius:.4rem; box-shadow:var(--lift); background:var(--card); }
  .reader-bar > button,.reader-step :is(button,select) { min-height:2.4rem; background:var(--tint); border:1px solid transparent; color:var(--accent); }
  .reader-step progress { height:.28rem; }
  .side a.talk { border:1px solid var(--line); background:var(--card); border-radius:.4rem; font-family:var(--ui); }
  .crumbs { display:flex; flex-wrap:wrap; gap:.35rem; align-items:center; margin:.25rem 0 1rem; font-size:.81rem; }
  .crumbs a,.tags a { background:var(--tint); padding:.2rem .55rem; border-radius:.4rem; }
  .wiki-body a,.body a,.notes a,blockquote a,.flow p a { text-decoration:underline; text-underline-offset:.2em; }
  h2 { letter-spacing:0; }
  .hero { position:relative; isolation:isolate; padding:1.6rem 0 2rem; margin:0 auto; }
  .hero::before,.hero::after {
    content:""; position:absolute; top:0; bottom:0; width:13%; z-index:-1;
    background:var(--accent); opacity:.68;
    mask:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%20100%20232%22%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-linejoin%3D%22round%22%20stroke-linecap%3D%22round%22%3E%0A%20%20%3Cdefs%3E%0A%20%20%20%20%3Cg%20id%3D%22volute%22%3E%0A%20%20%20%20%20%20%3Cpath%20d%3D%22M50%2013H20C-2%2013-1%2042%2018%2042C34%2042%2035%2020%2020%2020C8%2020%209%2036%2019%2036C28%2036%2027%2025%2020%2025C15%2025%2015%2032%2020%2031C22%2031%2022%2028%2020%2028%22%20stroke-width%3D%221.6%22/%3E%0A%20%20%20%20%20%20%3Cpath%20d%3D%22M50%2016H20C2%2016%203%2039%2018%2039C30%2039%2032%2023%2020%2023C12%2023%2012%2034%2019%2034M50%2020H27M29%2022H50M32%2032H50M31%2034H50M30%2036H50%22/%3E%0A%20%20%20%20%20%20%3Cpath%20d%3D%22M33%2023Q36%2035%2039%2023M41%2023Q44%2035%2047%2023M49%2023L50%2028M40%2025V30M32%2025V29M48%2025V30%22/%3E%0A%20%20%20%20%20%20%3Cpath%20d%3D%22M27%2041L22%20196M30%2043L26%20196M33%2043L30%20196M37%2043L35%20196M41%2043L40%20196M46%2043L45%20196%22/%3E%0A%20%20%20%20%20%20%3Cpath%20d%3D%22M28%2045L24%20195M31%2045L28%20195M34%2045L32%20195M38%2045L37%20195M42%2045L42%20195M47%2045L47%20195%22%20stroke-width%3D%22.65%22/%3E%0A%20%20%20%20%3C/g%3E%0A%20%20%3C/defs%3E%0A%20%20%3Cpath%20d%3D%22M6%204H94V8H6ZM8%208Q9%2013%2015%2013H85Q91%2013%2092%208ZM10%2010H90%22/%3E%0A%20%20%3Cuse%20href%3D%22%23volute%22/%3E%3Cuse%20href%3D%22%23volute%22%20transform%3D%22translate%28100%200%29%20scale%28-1%201%29%22/%3E%0A%20%20%3Cpath%20d%3D%22M28%2038H72V42H28ZM27%2040H73M50%2043V196M22%20193H78M21%20196H79V199H21ZM22%20199Q13%20202%2020%20205H80Q87%20202%2078%20199ZM18%20203H82M21%20205Q27%20209%2019%20212H81Q73%20209%2079%20205ZM18%20212H82V215H18ZM18%20215C9%20215%209%20222%2018%20222H82C91%20222%2091%20215%2082%20215ZM13%20220H87M10%20222H90V228H10ZM10%20226H90%22/%3E%0A%3C/svg%3E%0A") center / contain no-repeat;
  }
  .hero::before { left:0; }
  .hero::after { right:0; transform:scaleX(-1); }
  .hero h1 { font-size:clamp(1.55rem,3.1vw,2rem); letter-spacing:-.025em; margin:0; line-height:1.4; }
  .hero .lead { font-size:.94rem; line-height:1.85; max-width:66%; margin:.65rem auto 1.3rem; text-wrap:balance; }
  .hero-search { margin:0 auto; max-width:min(65%,36rem); }
  .hero-search > div { padding:.24rem; border:1px solid var(--muted); background:var(--bg); border-radius:.4rem; }
  .hero-search input { font:1rem var(--ui); padding:.55rem .8rem; border:0; background:var(--bg); border-radius:.3rem; }
  .hero-search button { border-radius:.28rem; min-height:2.65rem; font-weight:bold; }
  .hero-search .suggest { border:0; border-radius:.75rem; margin-top:.5rem; }
  .personal-home,.card,.overview,.discover,.research-panel,.reading-paths {
    background:var(--card); border:1px solid var(--line); border-radius:.4rem; box-shadow:var(--lift);
  }
  .overall { padding:1.4rem 1.8rem; gap:2rem; margin-top:1.1rem; font-size:.9rem; }
  .donut { width:13rem; height:13rem; }
  .donut div strong,.figures strong { color:var(--accent); font-weight:700; font-variant-numeric:tabular-nums; }
  .donut div strong { font-size:2rem; }
  .figures strong { font-size:1.35rem; line-height:1.45; }
  .legend,.langs { font-size:.84rem; }
  .research-panel,.reading-paths { margin:.7rem 0; padding:.25rem 1rem; }
  .research-panel > summary,.reading-paths > summary,.author > summary,main > details:not(.dropdown) > summary {
    display:flex; align-items:center; gap:.55rem; min-height:3rem; padding:.45rem 0; color:var(--accent); list-style:none;
  }
  :is(.author,main > details) > summary::after { content:"+"; margin-left:auto; font:1.25rem system-ui; }
  :is(.author,main > details)[open] > summary::after { content:"−"; }
  .discover,.overview { padding:1.4rem; }
  .discover > small { color:var(--accent); font:700 .8rem var(--ui); }
  .discover blockquote { margin:1rem 0; border-left:3px solid var(--accent); padding-left:1rem; font-size:1.18rem; }
  .shelf-head { border:0; font-size:1.45rem; }
  .shelf-head + a { margin-bottom:1rem; }
  .author { background:var(--card); border:1px solid var(--line); border-radius:.85rem; padding:.35rem 1rem; }
  .author > summary { flex-wrap:wrap; }
  .author > summary small { float:none; }
  .shelf li { border-top:1px solid var(--line); padding:.85rem 0; }
  .shelf-title a,.wiki .dash-section h2 a { display:inline-block; color:var(--accent); background:var(--tint); border-radius:.5rem; padding:.25rem .6rem; }
  .shelf-title i { display:block; }
  .cover { border-radius:.4rem; }
  .seg button:first-child { border-radius:.6rem 0 0 .6rem; }
  .seg button:last-child { border-radius:0 .6rem .6rem 0; }
  footer { border-top:1px solid var(--line); }
}
@media screen and (max-width:48rem) {
  header { gap:.65rem; padding-top:.85rem; }
  .brand { font-size:1.55rem; }
  .sub { margin:.25rem 0 .55rem; }
  header nav { display:flex; gap:.3rem; }
  header nav a { flex:1 0 21%; font-size:.78rem; padding:.35rem .1rem; min-height:2.7rem; }
  .account-bar { gap:.25rem; }
  .account-bar button,.account-bar .dropdown summary { font-size:.78rem; padding:.3rem .55rem; }
  .hero { padding:1rem 0 1.3rem; }
  .hero::before,.hero::after { width:12%; bottom:4.8rem; }
  .hero-search { max-width:30rem; width:100%; }
  .hero h1,.hero .lead { max-width:74%; margin-inline:auto; }
  .hero .lead { font-size:.84rem; margin-bottom:1rem; }
  .hero-search input { padding:.4rem; font-size:.92rem; }
  .hero-search button { padding:0 .85rem; }
  .overall { padding:1rem; gap:1rem; }
  .donut { width:9rem; height:9rem; }
  .figures { gap:.5rem 0; }
  .overview,.discover { padding:1rem; }
  .reader-bar { gap:.2rem; padding:.3rem .15rem; }
  .reader-bar > button,.reader-step :is(button,select),.reader-step > .back-reader { font-size:.78rem; padding:.25rem .35rem; }
  .toolbar > :is(a,button),.toolbar > .dropdown > summary { font-size:.8rem; padding:.4rem .6rem; }
  .author { padding:.25rem .65rem; }
  .author > summary { gap:.25rem; }
  .prog { min-width:0; flex-wrap:wrap; }
}
@media screen and (max-width:460px) {
  header { justify-content:center; }
  .account-bar { justify-content:center; }
  .brand { width:100%; }
  .hero h1 { font-size:clamp(1.03rem,5.1vw,1.35rem); }
}
@media screen {
  button:disabled { cursor:default; opacity:.55; }
  .reader-bar > button:enabled:hover,.reader-step button:enabled:hover { border-color:var(--accent); }
  .reading-tools .dropdown > div { min-width:9rem; }
  .research > a,.research > summary,.toc > summary { color:var(--accent); }
  .research > a,.wiki-body + details > summary,.discover details > summary {
    display:inline-block; border:1px solid var(--line); border-radius:var(--radius); background:var(--card); padding:.4rem .7rem;
  }
  .card { position:relative; padding-right:3rem; }
  .card::after { content:"→"; position:absolute; right:1rem; top:50%; transform:translateY(-50%); font-size:1.15rem; color:var(--muted); }
  .brand:hover { color:var(--accent); }
}
@media screen and (max-width:48rem) {
  .reading-tools .toolbar { position:relative; flex:1 0 100%; }
  .reading-tools .toolbar details.dropdown { position:static; }
  .reading-tools .dropdown > div { left:auto; right:0; }
  .reading-tools .jump input { width:8.1rem; }
  .reading-tools .toolbar { gap:.35rem; }
  .reading-tools .toolbar > :is(a,button),.reading-tools .toolbar > .dropdown > summary { padding-inline:.42rem; }
}
`;
