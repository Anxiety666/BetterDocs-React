import { ContactBlock, LegalPage, type LegalSection } from '@/components/legal-page';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Politique de confidentialité',
  description: 'Données personnelles traitées par le site ROB RUN / El Zobiom et le bot Discord El Zobbot, et droits des personnes.',
  robots: { index: true, follow: true },
};

function Row({ a, b, c }: { a: string; b: string; c: string }) {
  return (
    <tr className="border-t border-line align-top">
      <th scope="row" className="py-2.5 pr-4 text-left font-medium text-fg">
        {a}
      </th>
      <td className="py-2.5 pr-4">{b}</td>
      <td className="py-2.5">{c}</td>
    </tr>
  );
}

const sections: LegalSection[] = [
  {
    id: 'responsable',
    title: 'Responsable du traitement',
    body: (
      <>
        <p>
          Cette politique décrit les données personnelles traitées par le site <strong>ROB RUN / El Zobiom</strong> et le bot Discord{' '}
          <strong>El Zobbot</strong>, conformément au Règlement général sur la protection des données (RGPD) et aux conditions pour
          développeurs de Discord.
        </p>
        <ContactBlock />
      </>
    ),
  },
  {
    id: 'donnees',
    title: 'Données traitées',
    body: (
      <>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead>
              <tr>
                <th scope="col" className="pb-2 pr-4">
                  Donnée
                </th>
                <th scope="col" className="pb-2 pr-4">
                  Origine et contenu
                </th>
                <th scope="col" className="pb-2">
                  Finalité
                </th>
              </tr>
            </thead>
            <tbody>
              <Row
                a="Identité Discord"
                b="Fournie par Discord à la connexion : identifiant (snowflake), nom d’utilisateur, nom d’affichage, avatar (référence)."
                c="Vous identifier et afficher votre nom dans l’annuaire et l’historique."
              />
              <Row
                a="Appartenance et rôles"
                b="Présence sur le serveur du clan, identifiants des rôles détenus, date d’arrivée sur le serveur (Discord, par la connexion et par le bot)."
                c="Déterminer vos droits d’accès ; afficher l’annuaire et les statistiques."
              />
              <Row
                a="Connexions au site"
                b="Dates de première et dernière connexion au site (pas votre présence en ligne sur Discord)."
                c="Statistiques d’usage de l’espace privé."
              />
              <Row
                a="Profil facultatif"
                b="Pseudo ROB RUN déclaratif et courte présentation, saisis par vous."
                c="Personnaliser votre fiche de membre."
              />
              <Row
                a="Gestion du clan"
                b="Contributions, dépenses, recettes et mouvements de banque en ressources virtuelles : montant, date, commentaire éventuel, membre concerné, auteur de la saisie (identifiant et nom), canal (site ou Discord), révisions."
                c="Tenir la comptabilité virtuelle du clan, le classement et la trésorerie."
              />
              <Row
                a="Annonces"
                b="Titre, contenu, rôles ciblés, auteur ; état de publication sur Discord (identifiants de salon et de message)."
                c="Informer les membres sur le site et, si choisi, sur Discord."
              />
              <Row
                a="Opérations du clan"
                b="Titre, objectif, date, organisateur (identifiant et nom), rôles ciblés ; votre réponse (présent, incertain, absent), la date de réponse et, après l’opération, la présence constatée par un organisateur. Les rappels et avis de modification publiés sur Discord mentionnent les personnes présentes ou incertaines."
                c="Organiser les opérations, savoir sur qui compter et suivre la participation. Seuls les membres autorisés voient la liste des participants."
              />
              <Row
                a="Session"
                b="Identifiant de session (seule une empreinte HMAC est stockée), dates de création, d’activité et d’expiration, navigateur déclaré (user-agent)."
                c="Maintenir votre connexion et la sécuriser."
              />
              <Row
                a="Journal d’audit"
                b="Événements de sécurité et d’administration : connexions et refus, changements de permissions, synchronisation, opérations ; identifiant et nom de l’acteur, adresse IP, identifiants concernés. Jamais de montant, de commentaire, de contenu ni de secret."
                c="Sécurité, détection d’abus, traçabilité."
              />
              <Row
                a="Limitation de débit"
                b="Compteurs techniques par adresse IP ou utilisateur."
                c="Prévenir les abus. Purgés automatiquement."
              />
              <Row
                a="Actions en attente"
                b="Brouillon d’une commande Discord à confirmer (membre, montant, commentaire)."
                c="Demander confirmation avant écriture. Purgées après 7 jours."
              />
            </tbody>
          </table>
        </div>
        <p>
          Aucune donnée sensible au sens de l&apos;article 9 du RGPD n&apos;est demandée. Aucune donnée n&apos;est collectée par des
          traceurs publicitaires ou d&apos;analyse d&apos;audience.
        </p>
      </>
    ),
  },
  {
    id: 'discord',
    title: 'Discord OAuth2 et bot',
    body: (
      <>
        <p>
          <strong>Connexion.</strong> Le site demande uniquement les autorisations <strong>identify</strong> (identité du compte) et{' '}
          <strong>guilds.members.read</strong> (appartenance et rôles sur le serveur du clan). Le jeton d&apos;accès Discord est utilisé
          immédiatement puis <strong>révoqué</strong> ; il n&apos;est <strong>jamais stocké</strong>. Ni votre e-mail, ni vos messages, ni
          la liste de vos autres serveurs ne sont demandés.
        </p>
        <p>
          <strong>Bot.</strong> El Zobbot utilise les accès « Guilds » et « Server Members » (intent privilégié) pour tenir à jour la liste
          des membres et de leurs rôles. Il n&apos;utilise <strong>pas</strong> l&apos;accès au contenu des messages et n&apos;enregistre
          pas les conversations. Il traite les commandes slash que vous lui adressez et publie les annonces et les opérations (avec boutons
          de réponse et rappels) dans les salons configurés.
        </p>
        <p>
          Les identifiants Discord (identifiants de compte, de rôle, de salon, de message) sont conservés comme références techniques ; les
          noms de rôles ne servent que d’affichage. Discord reste responsable de ses propres traitements, régis par sa{' '}
          <a href="https://discord.com/privacy" rel="noopener noreferrer">
            politique de confidentialité
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: 'base-legale',
    title: 'Bases légales',
    body: (
      <>
        <p>
          Les traitements reposent sur l&apos;<strong>intérêt légitime</strong> de l&apos;éditeur à organiser et à sécuriser la communauté
          privée du clan (article 6.1.f du RGPD) pour l&apos;annuaire, la comptabilité virtuelle, les annonces et le journal d&apos;audit,
          et sur l&apos;
          <strong>exécution du service que vous demandez</strong> en vous connectant (article 6.1.b) pour la session et
          l&apos;authentification.
        </p>
        <p>Vous pouvez vous opposer à un traitement fondé sur l&apos;intérêt légitime (voir « Vos droits »).</p>
      </>
    ),
  },
  {
    id: 'destinataires',
    title: 'Destinataires et hébergement',
    body: (
      <>
        <p>
          Les données ne sont <strong>ni vendues, ni louées, ni cédées</strong> à des fins commerciales ou publicitaires, et ne servent à
          aucun profilage.
        </p>
        <ul>
          <li>
            <strong>Membres autorisés du clan</strong> : selon leurs rôles, ils voient l&apos;annuaire, les montants virtuels et
            l&apos;historique associé ; les administrateurs voient le journal d&apos;audit.
          </li>
          <li>
            <strong>Railway</strong> : l&apos;hébergeur sur lequel fonctionnent le site, le bot et la base de données PostgreSQL. Il traite
            les données pour notre compte.
          </li>
          <li>
            <strong>Discord</strong> : fournisseur de la connexion, du serveur et des salons où le bot publie.
          </li>
        </ul>
        <p>
          Les communications avec le site sont chiffrées (HTTPS). L&apos;accès à la base est restreint par un compte dédié aux droits
          limités.
        </p>
      </>
    ),
  },
  {
    id: 'conservation',
    title: 'Durées de conservation',
    body: (
      <>
        <ul>
          <li>
            <strong>Sessions</strong> : par défaut 24 h au plus, ou 2 h d&apos;inactivité ; supprimées à la déconnexion, au départ du
            serveur ou à l&apos;expiration (5 sessions simultanées au plus par membre).
          </li>
          <li>
            <strong>Limitation de débit</strong> et <strong>actions en attente</strong> : purgées automatiquement (minutes à 7 jours).
          </li>
          <li>
            <strong>Fiche membre</strong> (identité Discord, rôles, profil) : conservée tant que vous êtes membre. Après votre départ du
            serveur, vos données personnelles sont anonymisées ou supprimées au bout de <strong>90 jours</strong>.
          </li>
          <li>
            <strong>Adresses IP</strong> (journal d&apos;audit) : <strong>6 mois</strong>, puis effacées.
          </li>
          <li>
            <strong>Événements de connexion</strong> : <strong>12 mois</strong>.
          </li>
          <li>
            <strong>Journal d&apos;audit administratif</strong> : <strong>12 mois</strong> par défaut ; une durée plus longue n&apos;est
            possible que sur justification consignée.
          </li>
          <li>
            <strong>Annonces archivées</strong> : <strong>24 mois</strong>.
          </li>
          <li>
            <strong>Historique des ressources virtuelles</strong> : les montants, dates et totaux sont conservés pour l&apos;exactitude des
            comptes du clan (tenue en ajout seul), mais sans lien avec une personne identifiable une fois la personne anonymisée (voir « Vos
            droits »).
          </li>
        </ul>
        <p>
          Ces durées sont appliquées par des purges automatiques. Elles sont désactivées par défaut et ne s&apos;exécutent qu&apos;après
          activation confirmée par deux administrateurs distincts : tant qu&apos;une purge n&apos;est pas activée, la catégorie
          correspondante n&apos;est pas effacée automatiquement. Les <strong>sauvegardes</strong> éventuelles de l&apos;hébergeur ne sont
          pas modifiées par ces opérations ; leur durée de conservation dépend de la configuration de l&apos;hébergement et n&apos;est pas
          fixée par le site.
        </p>
        <p>À l&apos;arrêt définitif du service, les données sont supprimées avec la base de données.</p>
      </>
    ),
  },
  {
    id: 'droits',
    title: 'Vos droits et comment les exercer',
    body: (
      <>
        <p>
          Vous disposez des droits d&apos;<strong>accès</strong>, de <strong>rectification</strong>, d&apos;<strong>effacement</strong>, de{' '}
          <strong>limitation</strong>, d&apos;<strong>opposition</strong> et de <strong>portabilité</strong> de vos données (articles 15 à
          21 du RGPD).
        </p>
        <ul>
          <li>
            <strong>Rectification</strong> : vous modifiez vous-même votre pseudo ROB RUN et votre présentation depuis « Mon profil ». Votre
            nom et votre avatar proviennent de Discord et se mettent à jour à la connexion et par le bot ; modifiez-les dans Discord.
          </li>
          <li>
            <strong>Depuis le site</strong> : la rubrique « Mes données personnelles » de « Mon profil » vous permet de consulter vos
            données, de <strong>télécharger un export JSON</strong>, de déposer une demande (rectification, effacement, limitation,
            opposition, portabilité) et d&apos;en suivre l&apos;état. Aucune sortie du serveur Discord n&apos;est exigée pour exercer vos
            droits.
          </li>
          <li>
            <strong>Délai</strong> : une réponse vous est apportée dans un délai d&apos;<strong>un mois</strong>. Nous pouvons vous demander
            de prouver votre identité ; votre demande déposée depuis votre session Discord est rattachée à votre compte.
          </li>
          <li>
            <strong>Sans accès au site</strong> : écrivez au contact de l&apos;éditeur (voir « Responsable du traitement ») en indiquant
            votre identifiant ou nom Discord.
          </li>
          <li>
            <strong>Retirer l&apos;accès</strong> : vous pouvez à tout moment révoquer l&apos;application dans les paramètres Discord
            (Applications autorisées) et vous déconnecter du site.
          </li>
        </ul>
        <p>
          <strong>Effacement : ce qui est fait.</strong> L&apos;effacement est validé par deux administrateurs distincts (ou une validation
          justifiée si l&apos;échéance légale approche) et précédé d&apos;un délai de rétractation de 14 jours pendant lequel vous pouvez
          annuler. Il supprime votre fiche et vos sessions, remplace votre identité dans l&apos;historique et le journal par un pseudonyme
          aléatoire sans table de correspondance, et efface les commentaires libres vous concernant. Les messages d&apos;annonce publiés par
          le bot sont corrigés sur Discord. Vous êtes ensuite inscrit sur une liste d&apos;exclusion (votre identifiant Discord seul) pour
          que la synchronisation ne recrée pas vos données ; vous pouvez demander à la lever.
        </p>
        <p>
          <strong>Limites.</strong> Les montants et dates de l&apos;historique des ressources virtuelles, qui ne concernent pas de monnaie
          réelle, sont conservés sans votre identité, car l&apos;exactitude des comptes du clan l&apos;exige. Dans un petit clan, des
          recoupements (montant, date, contexte) pourraient permettre de deviner une personne : ces données sont dites pseudonymisées et non
          strictement anonymes. Les sauvegardes de l&apos;hébergeur et les messages Discord déjà lus ou copiés par des tiers ne peuvent pas
          être modifiés par le site.
        </p>
        <p>
          Vous pouvez introduire une réclamation auprès de l&apos;autorité de contrôle compétente, en France la{' '}
          <a href="https://www.cnil.fr" rel="noopener noreferrer">
            CNIL
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: 'centre-discord',
    title: 'Centre Discord de l’administration',
    body: (
      <>
        <p>
          Les administrateurs autorisés peuvent, depuis le site, consulter à la demande les messages de salons de ce serveur Discord et
          publier des messages sous l&apos;identité du bot El Zobbot. Cette fonction est désactivée par défaut et réservée aux
          administrateurs principaux, sauf délégation explicite.
        </p>
        <ul>
          <li>
            <strong>Aucune copie des conversations.</strong> Les messages sont lus en direct auprès de Discord, affichés dans le navigateur
            de l&apos;administrateur puis oubliés : le site n&apos;en conserve ni le texte, ni les pièces jointes. Seuls les salons que
            l&apos;administrateur a le droit de voir sur Discord sont lisibles ; les messages privés ne sont jamais accessibles.
          </li>
          <li>
            <strong>Journal des actions.</strong> Chaque envoi, modification ou suppression par le bot est enregistré avec
            l&apos;administrateur qui l&apos;a fait, le salon, l&apos;identifiant du message, la date et le résultat — sans le contenu des
            conversations. Ce journal suit la durée de conservation du journal d&apos;audit.
          </li>
          <li>
            <strong>Brouillons et modèles.</strong> Seul le texte écrit par l&apos;administrateur est conservé, jusqu&apos;à sa suppression.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: 'securite',
    title: 'Sécurité',
    body: (
      <ul>
        <li>
          Connexion par Discord uniquement, sans mot de passe ; jeton Discord jamais stocké ; seule l&apos;empreinte de votre session est
          conservée.
        </li>
        <li>Cookies de session strictement nécessaires (HttpOnly, SameSite, Secure en production), sans traceur ni cookie publicitaire.</li>
        <li>
          Droits recalculés à chaque requête à partir de vos rôles Discord ; contrôle côté serveur, protection contre les requêtes
          intersites et limitation de débit.
        </li>
        <li>Journal d’audit protégé en ajout seul et sans contenu sensible.</li>
      </ul>
    ),
  },
  {
    id: 'mineurs',
    title: 'Mineurs et modifications',
    body: (
      <>
        <p>
          Le service s&apos;adresse aux membres d&apos;un serveur Discord et suit l&apos;âge minimal imposé par Discord ; il n&apos;est pas
          destiné à collecter sciemment des données sur des enfants en deçà de cet âge.
        </p>
        <p>
          Cette politique peut être mise à jour ; la date figure en tête de page. Les conditions générales sont disponibles sur la page{' '}
          <a href="/conditions-utilisation">Conditions d&apos;utilisation</a>.
        </p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Politique de confidentialité"
      intro="Quelles données sont collectées par le site ROB RUN / El Zobiom et le bot El Zobbot, pourquoi, combien de temps, et comment exercer vos droits."
      sections={sections}
    />
  );
}
