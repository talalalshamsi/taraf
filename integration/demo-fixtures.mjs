// SYNTHETIC records shaped like the current documented export formats.
// Never copied from a real customer, real printer, or live inventory.
export const DEMO_REF="LOC-4b514a7b-1a18-4b75-9f89-12f804eb8b45";
export const DEMO_JOB="demo-production-001";
export const salesDemo={
  version:2,
  orders:[{id:"demo-sales-001",serialKey:DEMO_REF,name:"عميل تجريبي",phone:"000000000",
    service:"طباعة ثلاثية الأبعاد",source:"مباشر",qty:4,date:"2027-01-10",
    price:16000,paid:4000,status:"جديد",notes:"بيانات تجريبية"}],
  products:[],events:[],stock:{spools:[],moves:[],jobs:[]}
};
export const productionDemo={
  app:"print3d-calc",v:6,
  jobs:[{id:DEMO_JOB,name:"طلب إنتاج تجريبي",phone:"",due:"2027-01-10",date:"2027-01-01",
    st:"done",paid:0,R:{q:4,cur:"درهم",totalCost:26.80,total:60,w:32},
    used:true,ded:[{id:"demo-pla-a",g:20,mat:"PLA"},{id:"demo-pla-a",g:12,mat:"PLA"}]}],
  spools:[{id:"demo-pla-a",size:1000,left:968,mat:"PLA",color:"بيج"}],
  log:[{id:"demo-move-001",type:"use",spool:"demo-pla-a",g:32,job:DEMO_JOB}],
  invs:[]
};
export const confirmedDemo={reviewedActuals:true,eventId:"demo-verified-completion-001",
  actualCostCents:2750,actualUsage:[{spoolId:"demo-pla-a",centigrams:3300}]};
