test("chain basic linear", () => {
  const rows = [
    {id:1,project:"p",question:"q1",answer:"a1",start:1,status:"done",mode:"m"},
    {id:2,project:"p",replyTo:1,question:"q2",answer:"a2",start:2,status:"done",mode:"m"},
    {id:3,project:"p",replyTo:2,question:"q3",answer:"a3",start:3,status:"done",mode:"m"}
  ];
  equal(chain(rows,3), [rows[0],rows[1],rows[2]]);
});

test("chain cycle stops", () => {
  const rows = [
    {id:1,project:"p",replyTo:3,question:"q1",answer:"a1",start:1,status:"done",mode:"m"},
    {id:2,project:"p",replyTo:1,question:"q2",answer:"a2",start:2,status:"done",mode:"m"},
    {id:3,project:"p",replyTo:2,question:"q3",answer:"a3",start:3,status:"done",mode:"m"}
  ];
  const result = chain(rows,3);
  const ids = result.map(r=>r.id);
  const unique = new Set(ids);
  equal(ids.length, unique.size);
});

test("chain missing parent stops", () => {
  const rows = [
    {id:2,project:"p",replyTo:99,question:"q2",answer:"a2",start:2,status:"done",mode:"m"},
    {id:3,project:"p",replyTo:2,question:"q3",answer:"a3",start:3,status:"done",mode:"m"}
  ];
  equal(chain(rows,3), [rows[0],rows[1]]);
});

test("chain stops at different project", () => {
  const rows = [
    {id:1,project:"p1",question:"q1",answer:"a1",start:1,status:"done",mode:"m"},
    {id:2,project:"p2",replyTo:1,question:"q2",answer:"a2",start:2,status:"done",mode:"m"},
    {id:3,project:"p2",replyTo:2,question:"q3",answer:"a3",start:3,status:"done",mode:"m"}
  ];
  equal(chain(rows,3), [rows[1],rows[2]]);
});

test("threads 3-round chain single group", () => {
  const rows = [
    {id:"a",project:"p",question:"Hello",answer:"Hi",start:1,status:"open",mode:"m"},
    {id:"b",project:"p",replyTo:"a",question:"More?",answer:"Yes",start:2,status:"open",mode:"m"},
    {id:"c",project:"p",replyTo:"b",question:"Even more?",answer:"Sure",start:3,status:"open",mode:"m"}
  ];
  const result = threads(rows, {});
  equal(result.length, 1);
  equal(result[0].root, "a");
  equal(result[0].id, "c");
  equal(result[0].count, 3);
  equal(result[0].title, "Hello");
});

test("threads reverse input order 3-round", () => {
  const rows = [
    {id:"c",project:"p",replyTo:"b",question:"Even more?",answer:"Sure",start:3,status:"open",mode:"m"},
    {id:"b",project:"p",replyTo:"a",question:"More?",answer:"Yes",start:2,status:"open",mode:"m"},
    {id:"a",project:"p",question:"Hello",answer:"Hi",start:1,status:"open",mode:"m"}
  ];
  const result = threads(rows, {});
  equal(result.length, 1);
  equal(result[0].root, "a");
  equal(result[0].id, "c");
  equal(result[0].count, 3);
});

test("threads multiple groups sorted pinned then start desc", () => {
  const rows = [
    {id:"r1",project:"p",question:"First",answer:"A1",start:10,status:"open",mode:"m"},
    {id:"r2",project:"p",question:"Second",answer:"A2",start:20,status:"open",mode:"m"},
    {id:"r3",project:"p",question:"Third",answer:"A3",start:5,status:"open",mode:"m"}
  ];
  const meta = {r2:{pinned:true}};
  const result = threads(rows, meta);
  equal(result.length, 3);
  equal(result[0].root, "r2");
  equal(result[0].pinned, true);
  equal(result[1].root, "r1");
  equal(result[2].root, "r3");
});

test("threads trash filter", () => {
  const rows = [
    {id:"r1",project:"p",question:"Live",answer:"A1",start:10,status:"open",mode:"m"},
    {id:"r2",project:"p",question:"Dead",answer:"A2",start:20,status:"open",mode:"m"}
  ];
  const meta = {r2:{trashed:true}};
  const live = threads(rows, meta, "", false);
  equal(live.length, 1);
  equal(live[0].root, "r1");
  const dead = threads(rows, meta, "", true);
  equal(dead.length, 1);
  equal(dead[0].root, "r2");
});

test("threads search matches question answer attachment", () => {
  const rows = [
    {id:"r1",project:"p",question:"JavaScript help",answer:"Use JS",start:10,status:"open",mode:"m"},
    {id:"r2",project:"p",question:"Python help",answer:"Use Py",start:20,status:"open",mode:"m",attachment:{name:"script.py",text:"code"}}
  ];
  const res1 = threads(rows, {}, "script");
  equal(res1.length, 2);
  const res2 = threads(rows, {}, "script.py");
  equal(res2.length, 1);
  equal(res2[0].root, "r2");
});

test("threads title from meta or first 60 chars", () => {
  const longQ = "A".repeat(70);
  const rows = [
    {id:"r1",project:"p",question:longQ,answer:"ans",start:10,status:"open",mode:"m"},
    {id:"r2",project:"p",question:"Short",answer:"ans",start:20,status:"open",mode:"m"}
  ];
  const meta = {r2:{title:"Custom Title"}};
  const result = threads(rows, meta);
  const r1 = result.find(x=>x.root==="r1");
  const r2 = result.find(x=>x.root==="r2");
  equal(r1.title, "A".repeat(60));
  equal(r2.title, "Custom Title");
});

test("threads does not mutate input", () => {
  const rows = [
    {id:"r1",project:"p",question:"Q",answer:"A",start:1,status:"open",mode:"m"}
  ];
  const frozen = JSON.parse(JSON.stringify(rows));
  threads(rows, {});
  equal(rows, frozen);
});
