const endpoint="https://api.mainnet-beta.solana.com";
const prefix="/api/fill-transaction/";

// An archive lookup accepts only a transaction ID. RPC method, host, and
// commitment are fixed. Preserve the upstream JSON bytes including u64 values.
export function fillTransactions(fetchImpl, now) {
  let recent=[];
  return async function lookup(request, configuredEndpoint) {
    const url=new URL(request.url);
    const signature=url.pathname.slice(prefix.length);
    if(request.method!=="GET") return new Response(null,{status:405,headers:{allow:"GET"}});
    if(url.search || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) return new Response(null,{status:400});
    const time=now();
    recent=recent.filter(t=>time-t<60000);
    if(recent.length>=30) return new Response(null,{status:429,headers:{"retry-after":"60"}});
    recent.push(time);
    const signal=AbortSignal.any([request.signal,AbortSignal.timeout(8000)]);
    try {
      // Optional owner-configured archive provider. The client cannot choose a destination.
      const source=new URL(configuredEndpoint || endpoint);
      if (source.protocol!=="https:") return new Response(null,{status:503});
      const rpc=await fetchImpl(source.href,{method:"POST",headers:{"content-type":"application/json"},redirect:"manual",signal,
        body:JSON.stringify({jsonrpc:"2.0",id:1,method:"getTransaction",params:[signature,{encoding:"json",commitment:"finalized",maxSupportedTransactionVersion:0}]})});
      if(!rpc.ok) return new Response(null,{status:rpc.status>=400 ? rpc.status : 502});
      return new Response(rpc.body,{headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
    } catch {return new Response(null,{status:signal.aborted ? 504 : 502});}
  };
}
