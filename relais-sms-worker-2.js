// RELAIS SMS — pont entre gestion-sms.html et InfiniReach / Brevo / SMS Gateway Cloud
// ---------------------------------------------------------------------------------
// À QUOI ÇA SERT :
//   gestion-sms.html tourne directement dans votre navigateur. Or InfiniReach, Brevo et le
//   service Cloud de « SMS Gateway for Android » refusent les requêtes envoyées directement
//   depuis un navigateur (protection CORS). Ce petit programme, une fois déployé sur
//   Cloudflare Workers, sert d'intermédiaire : gestion-sms.html lui parle, et lui seul contacte
//   ces services — ce qui contourne le blocage.
//
// COMMENT LE DÉPLOYER (une seule fois, gratuit, ~5 minutes) :
//   1) Créez un compte gratuit sur workers.cloudflare.com.
//   2) Tableau de bord → Workers & Pages → Créer → Créer un Worker.
//   3) Effacez le code d'exemple, collez TOUT le contenu de ce fichier, cliquez sur Déployer.
//   4) Cloudflare vous donne une adresse du type https://relais-sms.votre-compte.workers.dev
//   5) Collez cette adresse dans gestion-sms.html, onglet « Paramètres » → carte
//      « Relais anti-CORS », puis cliquez sur « Enregistrer le relais ».
//
// UNE FOIS EN PLACE : rien d'autre à faire. gestion-sms.html détecte automatiquement l'adresse
// enregistrée et fait passer par ce relais tous les envois InfiniReach, Brevo et téléphone-Cloud.
// Ce relais ne stocke ni ne lit rien : il transmet simplement la requête telle quelle vers le
// bon service, puis renvoie la réponse telle quelle.
//
// FORMAT DES ADRESSES ATTENDUES PAR CE RELAIS :
//   https://<votre-relais>.workers.dev/proxy/infinireach/...  → transmis à https://api.infinireach.io/...
//   https://<votre-relais>.workers.dev/proxy/brevo/...        → transmis à https://api.brevo.com/...
//   https://<votre-relais>.workers.dev/proxy/smsgate/...      → transmis à https://api.sms-gate.app/...

const CIBLES = {
  infinireach: "https://api.infinireach.io",
  brevo: "https://api.brevo.com",
  smsgate: "https://api.sms-gate.app",
};

function entetesCORS() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  };
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: entetesCORS() });
    }

    const url = new URL(request.url);
    const segments = url.pathname.split("/").filter(Boolean); // ex: ["proxy","infinireach","api","v1","messages"]

    if (segments[0] !== "proxy" || !CIBLES[segments[1]]) {
      return new Response("Relais SMS actif. Utilisez /proxy/infinireach/... , /proxy/brevo/... ou /proxy/smsgate/...", {
        status: 200,
        headers: entetesCORS(),
      });
    }

    const base = CIBLES[segments[1]];
    const cheminRestant = segments.slice(2).join("/");
    const urlCible = base + "/" + cheminRestant + url.search;

    const entetesEnvoyes = new Headers(request.headers);
    entetesEnvoyes.delete("host");
    entetesEnvoyes.delete("origin");
    entetesEnvoyes.delete("referer");

    const options = {
      method: request.method,
      headers: entetesEnvoyes,
    };
    if (!["GET", "HEAD"].includes(request.method)) {
      options.body = await request.text();
    }

    try {
      const reponse = await fetch(urlCible, options);
      const entetesReponse = new Headers(reponse.headers);
      const cors = entetesCORS();
      Object.keys(cors).forEach((k) => entetesReponse.set(k, cors[k]));
      return new Response(reponse.body, { status: reponse.status, headers: entetesReponse });
    } catch (e) {
      return new Response(JSON.stringify({ erreur: "Le relais n'a pas pu joindre " + base }), {
        status: 502,
        headers: { "Content-Type": "application/json", ...entetesCORS() },
      });
    }
  },
};
