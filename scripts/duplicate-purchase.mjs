const base=process.env.API_URL??'http://localhost:4000/api/v1';const token=process.env.ACCESS_TOKEN;if(!token)throw new Error('Set ACCESS_TOKEN');const key=crypto.randomUUID();
const call=()=>fetch(`${base}/billing/purchases`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({planCode:'PREMIUM',provider:'MOCK'})}).then(r=>r.json());
const results=await Promise.all(Array.from({length:10},call));console.log('Unique purchase IDs:',new Set(results.map(r=>r.id)));
