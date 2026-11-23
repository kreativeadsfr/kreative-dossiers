// Wimmov : un client à part (abonnement 1 200 €/mois, 60 créas livrées par Kreative elle-même).
// Son espace, ses retours de la semaine, ses tarifs, l'accès du media buyer, et surtout :
// le stratégiste et la designer ne le voient jamais, les autres clients ne changent pas.
// Usage : node test_wimmov.mjs config-test.json  (depuis outils/tests)
import fs from 'node:fs'; import crypto from 'node:crypto';
const sec = JSON.parse(fs.readFileSync(process.argv[2])); const B = 'http://127.0.0.1:8787';
let ok = 0, ko = 0; const t = (nom, c, info = '') => { c ? ok++ : ko++; console.log((c ? '✅ ' : '❌ ') + nom + (c ? '' : '  → ' + info)); };
const get = (p, o = {}) => fetch(B + p, { redirect: 'manual', ...o });
const cookie = r => (r.headers.get('set-cookie') || '').split(';')[0];
const connecter = async mdp => cookie(await get('/_connexion', { method: 'POST', body: new URLSearchParams({ mdp, suite: '/' }) }));
const A = await connecter(sec.ACCES.dario), S = await connecter(sec.ACCES.strategiste), DZ = await connecter(sec.ACCES.andrea);
const api = async (p, ck, methode, corps) => { const r = await get(p, { method: methode || 'GET', headers: { Cookie: ck, 'Content-Type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined }); let d = null; try { d = await r.json(); } catch (e) {} return { s: r.status, d }; };
const webhook = async ev => {
  const corps = JSON.stringify(ev), ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', 'whsec_test_faux').update(ts + '.' + corps).digest('hex');
  return (await get('/api/stripe/webhook', { method: 'POST', headers: { 'Stripe-Signature': 't=' + ts + ',v1=' + sig, 'Content-Type': 'application/json' }, body: corps })).status;
};
const lignes = f => fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean) : [];
const pause = ms => new Promise(x => setTimeout(x, ms));
const emails = () => lignes('emails.log').map(l => JSON.parse(l).corps);
const png = (l, h) => { // un vrai PNG (en-tête + IHDR) de la bonne taille
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0); ihdr.write('IHDR', 4); ihdr.writeUInt32BE(l, 8); ihdr.writeUInt32BE(h, 12); ihdr[16] = 8; ihdr[17] = 6;
  return Buffer.concat([sig, ihdr, Buffer.alloc(12)]);
};
for (const f of ['emails.log', 'stripe.log', 'stripe_abo.log', 'livraison.log']) fs.rmSync(f, { force: true });

// ---------- l'espace ----------
let r = await api('/api/admin/clients', A, 'POST', { marque: 'Wimmov', contact: 'Hugo Raffaelli', email: 'hugo.raffaelli@wimmov.com', telephone: '07 00 00 00 00', site: 'wimmov.com' });
const wid = r.d.id; const W = cookie(await get(r.d.lien.replace(B, '')));
r = await api('/api/admin/clients', A, 'POST', { marque: 'Lumen', contact: 'Sara', email: 'sara@lumen.fr' });
const lid = r.d.id; const L = cookie(await get(r.d.lien.replace(B, '')));
let h = await (await get('/client/', { headers: { Cookie: W } })).text();
t('Wimmov arrive sur son propre espace', h.includes('<title>Espace Wimmov · Kreative</title>') && h.includes('/api/client/wimmov'));
t('Wimmov a l\'onglet App pour installer l\'espace sur son téléphone', h.includes("href: '#/app'") && h.includes('function ecranApp') && h.includes('Sur l\\\'écran d\\\'accueil'));
t('Wimmov n\'a pas de section « Nous contacter »', !h.includes('Nous contacter') && !h.includes('#/contact'));
h = await (await get('/client/', { headers: { Cookie: L } })).text();
t('un autre client garde l\'espace classique', h.includes('<title>Espace client · Kreative</title>') && !h.includes('/api/client/wimmov'));
h = await (await get('/client/?client=' + wid, { headers: { Cookie: A } })).text();
t('l\'aperçu admin de Wimmov montre son espace', h.includes('Espace Wimmov'));
r = await api('/api/client/wimmov', W);
t('ses données : contrat 60 créas, 1 200 €, 4 livraisons, ses tarifs', r.s === 200 && r.d.contrat.creas_mois === 60 && r.d.contrat.prix_mois === 1200 && r.d.contrat.livraisons_mois === 4 &&
  r.d.tarifs.packs.map(p => p.nb + ':' + p.prix).join(',') === '6:180,12:280,24:490' && r.d.tarifs.au_dela === 20 && /\/acces\//.test(r.d.lien), JSON.stringify(r.d).slice(0, 300));
t('un autre client n\'a pas d\'espace Wimmov', (await api('/api/client/wimmov', L)).s === 404);
t('Wimmov ne commande pas les packs classiques', (await api('/api/client/paiement', W, 'POST', { pack: 'growth', formule: 'unique' })).s === 403);
t('Wimmov ne résilie pas depuis son espace', (await api('/api/client/abonnement/resilier', W, 'POST', { abo: 'sub_x' })).s === 403);
t('… mais un autre client garde le paiement classique', (await api('/api/client/paiement', L, 'POST', { pack: 'growth', formule: 'unique' })).s === 200);

// ---------- le paiement de son abonnement (lien Stripe « Pack ULTRA ») ----------
const avantEmails = emails().length;
await webhook({ type: 'checkout.session.completed', data: { object: { id: 'cs_wim1', mode: 'subscription', payment_status: 'paid', amount_total: 120000, customer: 'cus_wim',
  subscription: 'sub_wim', invoice: 'in_w1', payment_link: 'plink_1UJxUZBaFgfyJZxjJCQHpo2g', customer_details: { email: 'Hugo.raffaelli@wimmov.com' }, metadata: {} } } });
await webhook({ type: 'invoice.paid', data: { object: { id: 'in_w1', status: 'paid', number: 'KRV-0100', billing_reason: 'subscription_create', parent: { subscription_details: { subscription: 'sub_wim', metadata: {} } },
  total: 120000, customer: 'cus_wim', created: 1, status_transitions: { paid_at: 1 } } } });
r = await api('/api/admin/wimmov', A);
let k = r.d.commandes[0];
t('le paiement crée le mois : 60 créas, 1 200 €, abonnement, en production, dossier caché', r.d.commandes.length === 1 && k.nb_creas === 60 && k.prix === 1200 && k.formule === 'mensuel' && k.statut === 'production' && /^WIMMOV_/.test(k.dossier), JSON.stringify(k));
t('… la facture Stripe donne son numéro au mois', k.ref === 'KRV-0100', k.ref);
t('… aucun email de brief ni d\'accès (Wimmov existe déjà)', emails().length === avantEmails, JSON.stringify(emails().slice(avantEmails)));
t('… aucun mois en double chez un autre client', (await api('/api/admin/clients/' + lid, A)).d.commandes.length === 0);

// ---------- Kreative livre (admin) ----------
r = await api('/api/admin/wimmov/livraisons', A, 'POST', { commande_id: k.id });
const l1 = r.d;
t('nouvelle livraison : brouillon « _L1 » du mois', r.s === 200 && l1.statut === 'brouillon' && l1.dossier === k.dossier + '_L1', JSON.stringify(r.d).slice(0, 200));
r = await api('/api/admin/wimmov/livraisons', A, 'POST', { commande_id: k.id });
t('… redemander reprend le même brouillon', r.d.id === l1.id);
const deposer = async (ck, liv, nom, l, hh, fmt) => (await get('/api/equipe/fichiers?livraison=' + liv + '&format=' + fmt + '&nom=' + nom + '&l=' + l + '&h=' + hh, { method: 'PUT', headers: { Cookie: ck, 'Content-Type': 'image/png' }, body: png(l, hh) })).status;
t('Kreative dépose les PNG', await deposer(A, l1.id, 'WIMMOV_STANDARD_01.png', 1080, 1080, '1x1') === 200 && await deposer(A, l1.id, 'WIMMOV_FEED_01.png', 1080, 1350, '4x5') === 200 && await deposer(A, l1.id, 'WIMMOV_REELS_01.png', 1080, 1920, '9x16') === 200);
t('la designer ne peut rien déposer dans une livraison Wimmov', await deposer(DZ, l1.id, 'x.png', 1080, 1080, '1x1') === 404);
r = await api('/api/client/wimmov', W);
t('un brouillon n\'est pas visible par Wimmov', r.d.commandes[0].livraisons.length === 0, JSON.stringify(r.d.commandes[0].livraisons));
const tg = lignes('livraison.log').length;
r = await api('/api/admin/wimmov/livraisons/' + l1.id + '/envoyer', A, 'POST'); await pause(400);
t('envoyer à Wimmov', r.s === 200 && /Livraison 1 envoyée/.test(r.d.message), JSON.stringify(r.d));
t('… aucun Telegram (livraison designer) ne part', lignes('livraison.log').length === tg);
let E = emails().filter(e => e.type === 'creatives');
t('… email « Livraison 1 disponible » à Hugo', E.length === 1 && E[0].a === 'hugo.raffaelli@wimmov.com' && /Livraison 1 disponible/.test(E[0].sujet), JSON.stringify(E));
t('… le mois reste en production (1 livraison sur 4)', (await api('/api/admin/wimmov', A)).d.commandes[0].statut === 'production');
t('… déjà envoyée : pas deux fois', (await api('/api/admin/wimmov/livraisons/' + l1.id + '/envoyer', A, 'POST')).s === 409);
r = await api('/api/client/wimmov', W);
t('Wimmov voit la livraison 1 (1 créative, 3 fichiers)', r.d.commandes[0].livraisons.length === 1 && r.d.commandes[0].livraisons[0].n === 1 && r.d.commandes[0].livraisons[0].creatives === 1 && r.d.commandes[0].livrees === 1, JSON.stringify(r.d.commandes[0]));
r = await api('/api/client/commandes/' + k.id + '/creatives', W);
const fic = r.d.livraisons[0].fichiers[0];
t('… et ses fichiers', r.d.livraisons.length === 1 && r.d.livraisons[0].fichiers.length === 3);
t('… qu\'il peut télécharger', (await get(fic.url, { headers: { Cookie: W } })).status === 200);
t('un autre client ne peut pas les ouvrir', (await get(fic.url, { headers: { Cookie: L } })).status === 403);
// ---------- Wimmov fait sa review : commenter, approuver, envoyer ses retours ----------
r = await api('/api/client/commentaires', W, 'POST', { fichier_id: fic.id, texte: 'Le titre plus gros, svp', forme: { type: 'rect', x: 0.1, y: 0.1, l: 0.3, h: 0.2 }, couleur: '#e5484d' });
t('Wimmov commente une créative', r.s === 200 && r.d.ok, JSON.stringify(r.d));
const fic2 = (await api('/api/client/commandes/' + k.id + '/creatives', W)).d.livraisons[0].fichiers[1];
r = await api('/api/client/fichiers/' + fic2.id + '/approuver', W, 'POST', { oui: true });
t('… en approuve une autre', r.s === 200);
const tgR = lignes("livraison.log").length, nRv = emails().length;
r = await api('/api/client/livraisons/' + l1.id + '/terminer', W, 'POST'); await pause(400);
t('… et envoie ses retours (review terminée, retouches)', r.s === 200 && r.d.approuvee === false, JSON.stringify(r.d));
const ER = emails().slice(nRv).filter(e => e.type === 'review');
t('… Kreative est prévenu par email, avec le lien de l\'admin Wimmov', ER.length === 1 && /admin\/#\/wimmov\/livraison\//.test(ER[0].lien || ''), JSON.stringify(ER).slice(0, 300));
t('… aucun Telegram', lignes('livraison.log').length === tgR);
r = await api('/api/admin/wimmov/livraisons/' + l1.dossier, A);
t('… l\'admin voit son commentaire', r.d.versions[0].statut === 'review_terminee' && r.d.versions[0].fichiers.some(f => f.commentaires.some(c => /titre plus gros/.test(c.texte))), JSON.stringify(r.d.versions[0]).slice(0, 300));

// ---------- l'équipe ne voit jamais Wimmov ----------
for (const [qui, ck] of [['stratégiste', S], ['designer', DZ]]) {
  r = await api('/api/equipe/livraisons', ck);
  if (r.s === 200) t(qui + ' : aucune livraison Wimmov dans la liste', !r.d.some(x => /^WIMMOV_/.test(x.dossier)), JSON.stringify(r.d.map(x => x.dossier)));
  t(qui + ' : la livraison Wimmov n\'existe pas', (await api('/api/equipe/livraisons/' + l1.dossier, ck)).s === 404);
  r = await api('/api/equipe/etats', ck);
  t(qui + ' : rien de Wimmov dans l\'état de la production', r.s === 200 && !JSON.stringify(r.d).includes('WIMMOV_'), JSON.stringify(r.d).slice(0, 200));
  t(qui + ' : ses fichiers sont introuvables', (await get(fic.url, { headers: { Cookie: ck } })).status === 404);
  t(qui + ' : impossible de commenter ses créatives', (await api('/api/equipe/commentaires', ck, 'POST', { fichier_id: fic.id, texte: 'test' })).s === 404);
}
t('designer : impossible de créer une livraison Wimmov', (await api('/api/equipe/livraisons', DZ, 'POST', { dossier: k.dossier + '_L2' })).s === 404);
r = await api('/api/equipe/etats', A);
t('l\'admin, lui, voit tout', JSON.stringify(r.d).includes('WIMMOV_'));

// ---------- une nouvelle version ----------
r = await api('/api/admin/wimmov/livraisons', A, 'POST', { dossier: l1.dossier });
// v93 (23/11, Dario) : la version 2 ne contient QUE le fichier commenté par Wimmov (la version 1 reste complète)
const fmtC = fic.format, taille = { '1x1': [1080, 1080], '4x5': [1080, 1350], '9x16': [1080, 1920] }[fmtC];
t('v93 : nouvelle version de la livraison 1 : seulement le fichier commenté', r.s === 200 && r.d.version === 2 && r.d.fichiers.length === 1 && r.d.fichiers[0].nom === fic.nom, JSON.stringify(r.d.fichiers.map(f => f.nom)));
// un PNG renommé remplace la créa du même numéro dans son format (crea=01)
t('PNG renommé, même numéro : il remplace l\'ancien', (await get('/api/equipe/fichiers?livraison=' + r.d.id + '&format=' + fmtC + '&nom=Wimmov-v2-01.png&l=' + taille[0] + '&h=' + taille[1] + '&crea=01', { method: 'PUT', headers: { Cookie: A, 'Content-Type': 'image/png' }, body: png(taille[0], taille[1]) })).status === 200);
const v2b = (await api('/api/admin/wimmov/livraisons/' + l1.dossier, A)).d;
const fv2 = (v2b.versions || []).find(x => x.version === 2);
t('… toujours 1 fichier, le nouveau', fv2 && fv2.fichiers.length === 1 && fv2.fichiers[0].nom === 'Wimmov-v2-01.png', JSON.stringify(fv2 && fv2.fichiers.map(f => f.nom)));
t('… le × retire un fichier du brouillon (admin)', (await api('/api/equipe/fichiers/' + fv2.fichiers[0].id, A, 'DELETE')).s === 200 && (await api('/api/admin/wimmov/livraisons/' + l1.dossier, A)).d.versions[0].fichiers.length === 0);
await get('/api/equipe/fichiers?livraison=' + r.d.id + '&format=' + fmtC + '&nom=Wimmov-v2-01.png&l=' + taille[0] + '&h=' + taille[1] + '&crea=01', { method: 'PUT', headers: { Cookie: A, 'Content-Type': 'image/png' }, body: png(taille[0], taille[1]) });
await api('/api/admin/wimmov/livraisons/' + r.d.id + '/envoyer', A, 'POST'); await pause(400);
E = emails().filter(e => e.type === 'creatives');
t('… email « nouvelle version »', /Livraison 1 : nouvelle version/.test(E[E.length - 1].sujet), E[E.length - 1].sujet);
// v83 : corriger des fichiers sans prévenir Wimmov
r = await api('/api/admin/wimmov/livraisons', A, 'POST', { dossier: l1.dossier });
const v3 = r.d; const nEm = emails().length;
await get('/api/equipe/fichiers?livraison=' + v3.id + '&format=1x1&nom=WIMMOV_STANDARD_01b.png&l=1080&h=1080&crea=01', { method: 'PUT', headers: { Cookie: A, 'Content-Type': 'image/png' }, body: png(1080, 1080) });
r = await api('/api/admin/wimmov/livraisons/' + v3.id + '/envoyer', A, 'POST', { silencieux: true }); await pause(400);
t('mise à jour sans email : envoyée, aucun email', r.s === 200 && /sans email/.test(r.d.message) && emails().length === nEm, JSON.stringify(r.d) + ' ' + (emails().length - nEm));
const LW = (await api('/api/client/commandes/' + k.id + '/creatives', W)).d.livraisons.filter(x => x.dossier === l1.dossier), vW = LW.map(x => x.version);
t('… Wimmov voit la version 3', vW.includes(3), JSON.stringify(vW));
t('v93 : Wimmov garde chaque version : la 1 complète (3 fichiers), la 2 et la 3 avec seulement le fichier corrigé', [1, 2, 3].every(v => vW.includes(v)) && LW.find(x => x.version === 1).fichiers.length === 3 && LW.find(x => x.version === 2).fichiers.length === 1 && LW.find(x => x.version === 3).fichiers.length === 1, JSON.stringify(LW.map(x => x.version + ':' + x.fichiers.length)));
const ligneW = (await api('/api/client/wimmov', W)).d.commandes[0].livraisons.find(x => x.dossier === l1.dossier);
t('v93 : la ligne de la livraison garde le total (1 créa) et compte les corrigées', ligneW.creatives === 1 && ligneW.corrigees === 1 && ligneW.version === 3, JSON.stringify(ligneW));
// la nouvelle version (v3) : Wimmov approuve tout et valide la livraison ; le mois continue (1 livraison sur 4)
const v2 = (await api('/api/client/commandes/' + k.id + '/creatives', W)).d.livraisons.find(x => x.dossier === l1.dossier && x.version === 3);
r = await api('/api/client/livraisons/' + v2.id + '/tout-approuver', W, 'POST');
const fV = await api('/api/client/livraisons/' + v2.id + '/terminer', W, 'POST');
t('Wimmov approuve tout et valide la livraison 1', r.s === 200 && fV.s === 200 && fV.d.approuvee === true && fV.d.valide === false, JSON.stringify(fV.d));
t('… le mois n\'est pas terminé pour autant (livraison 1 sur 4)', (await api('/api/admin/wimmov', A)).d.commandes.find(x => x.id === k.id).statut !== 'valide');
r = await api('/api/admin/wimmov/livraisons', A, 'POST', { commande_id: k.id });
t('livraison suivante : « _L2 »', r.d.dossier === k.dossier + '_L2', r.d.dossier);

// ---------- l'accès partagé (le media buyer) ----------
r = await api('/api/client/wimmov/acces', W, 'PATCH', { emails: ['Media@Wimmov.com', 'pas-un-email', 'hugo.raffaelli@wimmov.com'] }); await pause(400);
t('Hugo ajoute son media buyer (adresse propre, sans lui-même ni l\'invalide)', r.s === 200 && JSON.stringify(r.d.emails) === '["media@wimmov.com"]', JSON.stringify(r.d));
E = emails().filter(e => e.type === 'acces');
t('… le media buyer reçoit tout de suite le lien de l\'espace Wimmov', E.length === 1 && E[0].a === 'media@wimmov.com' && /espace Kreative/.test(E[0].sujet) && /retours de la semaine/.test(E[0].html), JSON.stringify(E).slice(0, 300));
const nE = emails().length;
await get('/api/client/lien', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'media@wimmov.com' }) });
await new Promise(x => setTimeout(x, 300));
t('le media buyer peut redemander le lien avec son email', emails().slice(nE).some(e => e.type === 'acces' && e.a === 'media@wimmov.com'));
const l2 = (await api('/api/admin/wimmov/livraisons', A, 'POST', { commande_id: k.id })).d;
await deposer(A, l2.id, 'WIMMOV_STANDARD_02.png', 1080, 1080, '1x1');
const nC = emails().filter(e => e.type === 'creatives').length;
await api('/api/admin/wimmov/livraisons/' + l2.id + '/envoyer', A, 'POST'); await pause(400);
E = emails().filter(e => e.type === 'creatives').slice(nC);
t('après 2 livraisons sur 4, toujours en production', (await api('/api/admin/wimmov', A)).d.commandes.find(x => x.id === k.id).statut === 'production');
t('une livraison part à Hugo ET au media buyer', E.map(e => e.a).sort().join(',') === 'hugo.raffaelli@wimmov.com,media@wimmov.com', JSON.stringify(E.map(e => e.a)));

// v90 (17/11) : programmer l'envoi d'une livraison : Wimmov ne voit rien avant l'heure, le Cron l'envoie ensuite (une seule fois)
{
  const l3 = (await api('/api/admin/wimmov/livraisons', A, 'POST', { commande_id: k.id })).d;
  r = await api('/api/admin/wimmov/livraisons/' + l3.id + '/envoyer', A, 'POST', { programme_le: Date.now() + 864e5 }); t('programmer sans fichier : refusé', r.s === 400, r.s);
  await deposer(A, l3.id, 'WIMMOV_STANDARD_03.png', 1080, 1080, '1x1');
  r = await api('/api/admin/wimmov/livraisons/' + l3.id + '/envoyer', A, 'POST', { programme_le: Date.now() - 6e4 }); t('une heure passée : refusée', r.s === 400, r.s);
  const quand = Date.now() + 2 * 864e5, nC3 = emails().filter(e => e.type === 'creatives').length;
  r = await api('/api/admin/wimmov/livraisons/' + l3.id + '/envoyer', A, 'POST', { programme_le: quand }); t('livraison programmée', r.s === 200 && r.d.programme_le === quand, JSON.stringify(r.d));
  let ad = (await api('/api/admin/wimmov', A)).d.commandes.find(x => x.id === k.id).livraisons.find(x => x.id === l3.id);
  t('… l\'admin la voit programmée, encore en brouillon', ad && ad.statut === 'brouillon' && ad.programme_le === quand, JSON.stringify(ad));
  const vueW = JSON.stringify((await api('/api/client/wimmov', W)).d || {});
  t('… Wimmov ne la voit pas', !vueW.includes(l3.id));
  await pause(300); t('… aucun email avant l\'heure', emails().filter(e => e.type === 'creatives').length === nC3);
  // v92 (23/11) : Kreative reçoit la preuve que l'envoi est enregistré, puis qu'il est parti
  const P1 = emails().filter(e => e.type === 'wimmov_programme');
  t('v92 : email à Kreative « Livraison 3 programmée » avec le jour et l\'heure', P1.length === 1 && /Livraison 3 programmée/.test(P1[0].sujet) && /partira le \w+ \d+ \w+ à \d+ h \d\d/.test(P1[0].html), JSON.stringify(P1.map(e => e.sujet)));
  const hist = JSON.stringify((await api('/api/admin/clients/' + (await api('/api/admin/wimmov', A)).d.client.id, A)).d.activite || []);
  t('v92 : l\'historique du client garde la programmation et son heure', /Livraison 3 programmée le \w+ \d+ \w+ à \d+ h/.test(hist), hist.slice(0, 200));
  const cron = async at => { const x = await get('/api/n8n/rappels', { method: 'POST', headers: { 'X-Kreative-Cle': sec.CLE, 'Content-Type': 'application/json' }, body: JSON.stringify({ a: at }) }); return { s: x.status, d: await x.json().catch(() => null) }; };
  r = await cron(quand - 6e4); t('le Cron avant l\'heure : rien ne part', r.d && r.d.wimmov === 0, JSON.stringify(r.d));
  r = await cron(quand + 6e4); await pause(400); t('le Cron à l\'heure : la livraison part', r.d && r.d.wimmov === 1, JSON.stringify(r.d));
  const E3 = emails().filter(e => e.type === 'creatives').slice(nC3);
  t('… email « Livraison 3 disponible » à Hugo et au media buyer', E3.length === 2 && E3.every(e => /Livraison 3 disponible/.test(e.sujet)), JSON.stringify(E3.map(e => e.sujet)));
  ad = (await api('/api/admin/wimmov', A)).d.commandes.find(x => x.id === k.id).livraisons.find(x => x.id === l3.id);
  t('… envoyée, plus programmée', ad.statut === 'envoyee' && !ad.programme_le, JSON.stringify(ad));
  const P2 = emails().filter(e => e.type === 'wimmov_programme');
  t('v92 : email à Kreative « Livraison 3 envoyée à Wimmov »', P2.length === 2 && /Livraison 3 envoyée à Wimmov/.test(P2[1].sujet), JSON.stringify(P2.map(e => e.sujet)));
  r = await cron(quand + 12e4); t('… et une seule fois', r.d.wimmov === 0);
  // annuler une programmation
  const l4 = (await api('/api/admin/wimmov/livraisons', A, 'POST', { commande_id: k.id })).d;
  await deposer(A, l4.id, 'WIMMOV_STANDARD_04.png', 1080, 1080, '1x1');
  await api('/api/admin/wimmov/livraisons/' + l4.id + '/envoyer', A, 'POST', { programme_le: quand });
  { // la page de l'admin : bandeau « Envoi programmé le … », « Envoyer maintenant », fenêtre pour changer l'heure
    const { createRequire } = await import('node:module'); const { chromium } = createRequire(import.meta.url)('playwright');
    const nav = await chromium.launch(), ctx = await nav.newContext({ viewport: { width: 1400, height: 900 }, timezoneId: 'Europe/Paris', locale: 'fr-FR' });
    await ctx.addCookies([{ name: A.split('=')[0], value: A.split('=').slice(1).join('='), url: B }]);
    const pg = await ctx.newPage(), err = []; pg.on('pageerror', e => err.push(e.message));
    await pg.goto(B + '/admin/#/wimmov/livraison/' + l4.dossier); await pg.waitForSelector('.prog-wim', { timeout: 15000 }).catch(() => {});
    const ban = await pg.textContent('.prog-wim').catch(() => '');
    t('admin : bandeau « Envoi programmé le … à … h … »', /Envoi programmé le \S+ \d+ \S+ à \d\d h \d\d/.test(ban), ban);
    t('… bouton « Envoyer maintenant »', /Envoyer maintenant/.test(await pg.textContent('#lv-envoyer').catch(() => '')));
    await pg.click('#lv-prog'); await pg.waitForSelector('#p-jour', { timeout: 5000 }).catch(() => {});
    t('… « Changer l\'heure » ouvre la fenêtre avec le jour et l\'heure', !!(await pg.$('#p-jour')) && /Envoi le/.test(await pg.textContent('#p-resume').catch(() => '')));
    await pg.keyboard.press('Escape');
    t('admin Wimmov : aucune erreur JavaScript', !err.length, err.join(' | '));
    await nav.close();
  }
  r = await api('/api/admin/wimmov/livraisons/' + l4.id + '/envoyer', A, 'POST', { annuler_programme: true }); t('annuler la programmation', r.s === 200);
  r = await cron(quand + 6e4); t('… le Cron ne l\'envoie plus', r.d.wimmov === 0);
  await api('/api/equipe/livraisons/' + l4.id, A, 'DELETE');
}

// ---------- les retours de la semaine ----------
r = await api('/api/client/wimmov/retours', W, 'POST'); const rid = r.d.id;
t('brouillon de retours', r.s === 200 && /^wr_/.test(rid));
t('le même brouillon revient tant qu\'il n\'est pas envoyé', (await api('/api/client/wimmov/retours', W, 'POST')).d.id === rid);
t('rien d\'écrit, pas de lien valable, pas de fichier : refusé', (await api('/api/client/wimmov/retours/' + rid + '/envoyer', W, 'POST', { texte: '  ', liens: ['javascript:alert(1)'] })).s === 400);
let p = await get('/api/client/wimmov/pieces?retour=' + rid + '&nom=' + encodeURIComponent('Rapport semaine 42.pdf'), { method: 'PUT', headers: { Cookie: W, 'Content-Type': 'application/pdf' }, body: Buffer.from('%PDF-1.4 test') });
let pj = await p.json();
t('Wimmov joint un fichier (PDF)', p.status === 200 && /^wp_/.test(pj.id), JSON.stringify(pj));
t('Lumen ne peut pas joindre à ses retours', (await get('/api/client/wimmov/pieces?retour=' + rid + '&nom=x.pdf', { method: 'PUT', headers: { Cookie: L, 'Content-Type': 'application/pdf' }, body: Buffer.from('x') })).status === 404);
const nR = emails().length;
r = await api('/api/client/wimmov/retours/' + rid + '/envoyer', W, 'POST', { texte: 'Les créas 3 et 7 ont cartonné.\nPlus de témoignages la semaine prochaine.', liens: ['wimark.wimmov.com/partage/rapport', 'javascript:alert(1)'] });
await pause(400);
t('Wimmov envoie ses retours', r.s === 200, JSON.stringify(r.d));
E = emails().slice(nR).filter(e => e.type === 'wimmov_retours');
t('… Kreative reçoit un email avec le texte et le lien', E.length === 1 && /Wimmov · retours de la semaine/.test(E[0].sujet) && /cartonné/.test(E[0].html) && /https:\/\/wimark\.wimmov\.com\/partage\/rapport/.test(E[0].html) && !/javascript/.test(E[0].html), JSON.stringify(E).slice(0, 400));
t('… déjà envoyés : pas deux fois', (await api('/api/client/wimmov/retours/' + rid + '/envoyer', W, 'POST', { texte: 'x' })).s === 409);
r = await api('/api/admin/wimmov', A);
const ret = r.d.retours[0];
t('l\'admin voit les retours : texte, lien, fichier', ret && ret.liens.length === 1 && ret.pieces.length === 1 && ret.pieces[0].nom === 'Rapport semaine 42.pdf', JSON.stringify(ret));
t('l\'admin ouvre le fichier joint', (await get(ret.pieces[0].url, { headers: { Cookie: A } })).status === 200);
t('Wimmov aussi', (await get(ret.pieces[0].url, { headers: { Cookie: W } })).status === 200);
t('la designer et un autre client : non', (await get(ret.pieces[0].url, { headers: { Cookie: DZ } })).status === 403 && (await get(ret.pieces[0].url, { headers: { Cookie: L } })).status === 403);
r = await api('/api/client/wimmov', W);
t('Wimmov retrouve ses retours envoyés', r.d.retours.length === 1 && r.d.retours[0].texte.includes('cartonné'));

// ---------- des créatives en plus, à ses anciens prix ----------
const stripeLog = () => lignes('stripe.log').map(l => decodeURIComponent(l.replace(/\+/g, ' ')));
const nS = stripeLog().length;
r = await api('/api/client/wimmov/paiement', W, 'POST', { nb_creas: 12 });
let s = stripeLog().slice(nS).join('\n');
t('12 créas : 280 €, paiement en une fois, marqué Wimmov', r.s === 200 && r.d.total === 280 && /unit_amount\]=28000/.test(s) && /metadata\[wimmov\]=1/.test(s) && /mode=payment/.test(s) && /Pack Growth/.test(s), s.slice(0, 300));
t('6 créas : 180 €, 24 créas : 490 €', (await api('/api/client/wimmov/paiement', W, 'POST', { nb_creas: 6 })).d.total === 180 && (await api('/api/client/wimmov/paiement', W, 'POST', { nb_creas: 24 })).d.total === 490);
t('30 créas : 20 € la créative (600 €)', (await api('/api/client/wimmov/paiement', W, 'POST', { nb_creas: 30 })).d.total === 600);
t('7 créas : refusé', (await api('/api/client/wimmov/paiement', W, 'POST', { nb_creas: 7 })).s === 400);
const nB = emails().length;
await webhook({ type: 'checkout.session.completed', data: { object: { id: 'cs_wim_extra', mode: 'payment', payment_status: 'paid', amount_total: 28000, customer: 'cus_wim',
  customer_details: { email: 'hugo.raffaelli@wimmov.com' }, metadata: { wimmov: '1', kreative_client: wid, nb_creas: '12', total: '280' } } } });
r = await api('/api/admin/wimmov', A);
const extra = r.d.commandes.find(x => x.formule === 'unique');
t('le paiement crée la commande en plus : 12 créas, 280 €, en production', extra && extra.nb_creas === 12 && extra.prix === 280 && extra.statut === 'production' && /^WIMMOV_/.test(extra.dossier), JSON.stringify(r.d.commandes));
t('… sans email de brief', emails().length === nB);

// ---------- le renouvellement mensuel ----------
const nM = emails().length;
await webhook({ type: 'invoice.paid', data: { object: { id: 'in_w2', status: 'paid', number: 'KRV-0101', billing_reason: 'subscription_cycle', parent: { subscription_details: { subscription: 'sub_wim', metadata: {} } },
  total: 120000, customer: 'cus_wim', created: 2, status_transitions: { paid_at: 2 } } } });
r = await api('/api/admin/wimmov', A);
const mois = r.d.commandes.filter(x => x.formule === 'mensuel');
t('nouveau mois payé : un 2e mois, en production, dossier caché', mois.length === 2 && mois.every(x => x.statut === 'production' && /^WIMMOV_/.test(x.dossier) && x.nb_creas === 60), JSON.stringify(mois));
t('… pas de « Votre brief de … » pour Wimmov', !emails().slice(nM).some(e => e.type === 'brief_mois') && !/^Votre brief/.test((await api('/api/client/notifications/derniere', W)).d.titre || ''));

// ---------- pas d'engagement de 3 mois pour Wimmov ----------
fs.rmSync('stripe_abo.log', { force: true });
await webhook({ type: 'customer.subscription.updated', created: Math.floor(Date.now() / 1000), data: { object: { id: 'sub_wim', status: 'active', cancel_at_period_end: true, current_period_end: Math.floor(Date.now() / 1000) + 20 * 86400,
  billing_cycle_anchor: Math.floor(Date.now() / 1000) - 10 * 86400, start_date: Math.floor(Date.now() / 1000) - 10 * 86400 } } });
t('une résiliation de Wimmov dans Stripe n\'est pas repoussée', !lignes('stripe_abo.log').length, lignes('stripe_abo.log').join(' '));
r = await api('/api/admin/wimmov', A);
t('… l\'admin voit l\'abonnement résilié', r.d.abonnements[0] && r.d.abonnements[0].statut === 'resiliation', JSON.stringify(r.d.abonnements));

// ---------- l'admin : mois à la main, lien d'accès ----------
r = await api('/api/admin/wimmov/commandes', A, 'POST', { type: 'extra', nb_creas: 24 });
r = await api('/api/admin/wimmov', A);
t('l\'admin ajoute des créatives en plus à la main (prix calculé : 490 €)', r.d.commandes.some(x => x.formule === 'unique' && x.nb_creas === 24 && x.prix === 490 && /^WIMMOV_/.test(x.dossier)));
const nL = emails().length;
r = await api('/api/admin/wimmov/lien', A, 'POST', {}); await pause(400);
E = emails().slice(nL);
t('« Envoyer le lien à tout le monde » : Hugo et le media buyer', r.s === 200 && E.map(e => e.a).sort().join(',') === 'hugo.raffaelli@wimmov.com,media@wimmov.com', JSON.stringify(E.map(e => e.a)));
const nL2 = emails().length;
r = await api('/api/admin/clients/' + wid + '/envoyer-lien', A, 'POST'); await pause(400);
t('le bouton « Envoyer le lien » de la fiche client envoie le lien Wimmov', r.s === 200 && emails().slice(nL2).every(e => /retours de la semaine/.test(e.html)) && emails().slice(nL2).length === 2);
const nL3 = emails().length;
await api('/api/admin/clients/' + lid + '/envoyer-lien', A, 'POST'); await pause(400);
t('… et pour un autre client, l\'email classique', emails().slice(nL3).length === 1 && /votre brief/.test(emails().slice(nL3)[0].html));
t('l\'ancienne page admin Wimmov renvoie vers la section de l\'admin', /admin\/#\/wimmov/.test(await (await get('/admin/wimmov.html', { headers: { Cookie: A } })).text()));
t('… pas pour le stratégiste', (await get('/admin/wimmov.html', { headers: { Cookie: S } })).status === 302);
t('l\'admin Wimmov est refusé aux autres', (await api('/api/admin/wimmov', S)).s === 403 && (await api('/api/admin/wimmov', W)).s === 403);
console.log('\n' + ok + ' OK, ' + ko + ' en échec');
