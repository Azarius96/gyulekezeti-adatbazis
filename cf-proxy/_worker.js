// Cloudflare Pages "Advanced Mode" worker - egyszerű, átlátszó proxy.
//
// A gyülekezeti adatbázis alkalmazás az Oracle-szerveren fut, egy ingyenes "sslip.io" domainen
// keresztül elérve HTTPS-sel (Coolify + Let's Encrypt) - ezt a domaint viszont néhány romániai
// szolgáltatónál blokkolják (gyakran visszaélésre használt, IP-t domainbe ágyazó szolgáltatás).
//
// Ez a worker egy megbízható, senki által nem blokkolt "*.pages.dev" cím MÖGÖTT fut a Cloudflare
// saját hálózatán - a látogató böngészője kizárólag ezzel a pages.dev címmel beszél, a tényleges
// (blokkolt) sslip.io címet a Cloudflare szerverei érik el a háttérben, amit a romániai szűrés
// nem érint (az nem a látogató saját internetkapcsolatán megy keresztül).
//
// Minden kérést (útvonal, metódus, fejlécek, törzs) változtatás nélkül továbbít, és a választ is
// változtatás nélkül adja vissza - beleértve a bejelentkezési sütiket (Set-Cookie) is.
//
// Egyetlen kivétel: a látogató IP-címét külön fejlécben adja át a szervernek, a PROXY_SECRET titokkal
// igazolva (ugyanaz az érték kell a Pages projekt és a szerver környezeti változójában is). Enélkül a
// szerver minden itt átmenő látogatót a Cloudflare címén, közös keretben korlátozna.

const ORIGIN = "https://80.225.93.185.sslip.io";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const targetUrl = new URL(url.pathname + url.search, ORIGIN);

    const headers = new Headers(request.headers);
    // A látogató által küldött ilyen fejléceket mindig eldobjuk.
    headers.delete("x-proxy-titok");
    headers.delete("x-proxy-kliens-ip");
    const kliensIp = request.headers.get("cf-connecting-ip");
    if (env.PROXY_SECRET && kliensIp) {
      headers.set("x-proxy-titok", env.PROXY_SECRET);
      headers.set("x-proxy-kliens-ip", kliensIp);
    }

    const proxyRequest = new Request(targetUrl.toString(), {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "manual",
    });

    const response = await fetch(proxyRequest);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  },
};
