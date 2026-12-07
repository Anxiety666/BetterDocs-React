import { ContactBlock, LegalPage, type LegalSection } from '@/components/legal-page';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: "Conditions d'utilisation",
  description: "Conditions d'utilisation du site ROB RUN / El Zobiom et du bot Discord El Zobbot.",
  robots: { index: true, follow: true },
};

const sections: LegalSection[] = [
  {
    id: 'objet',
    title: 'Objet et éditeur',
    body: (
      <>
        <p>
          Le site <strong>ROB RUN / El Zobiom</strong> et le bot Discord <strong>El Zobbot</strong> forment un outil privé de gestion de
          clan : annuaire des membres, suivi des ressources virtuelles du clan, annonces et administration. Ils sont réservés aux membres du
          serveur Discord concerné.
        </p>
        <p>En utilisant le site ou le bot, vous acceptez les présentes conditions. Si vous les refusez, n&apos;utilisez pas le service.</p>
        <ContactBlock />
      </>
    ),
  },
  {
    id: 'acces',
    title: 'Accès et compte',
    body: (
      <>
        <p>
          L&apos;accès se fait uniquement par <strong>connexion Discord</strong> (OAuth2). Aucun mot de passe n&apos;est créé ni saisi sur
          le site. Seuls les membres présents sur le serveur Discord du clan peuvent accéder aux pages privées.
        </p>
        <p>
          Vos droits dans l&apos;outil découlent de vos <strong>rôles Discord</strong>, relus auprès de Discord. Si vous perdez un rôle ou
          quittez le serveur, vos accès sont retirés et vos sessions sont fermées. Les droits ne sont jamais figés : ils sont recalculés à
          chaque requête.
        </p>
        <p>
          Vous êtes responsable de la sécurité de votre compte Discord. Ne partagez pas votre session et déconnectez-vous sur un appareil
          partagé.
        </p>
      </>
    ),
  },
  {
    id: 'virtuel',
    title: 'Ressources virtuelles uniquement',
    body: (
      <>
        <p>
          Les montants affichés (argent rapporté ou dépensé, banque et trésorerie du clan, classement de rentabilité) sont des{' '}
          <strong>ressources virtuelles</strong> de la communauté : un suivi déclaratif tenu par les membres autorisés. Ils ne représentent{' '}
          <strong>aucune monnaie réelle</strong> et n&apos;ouvrent droit à aucun paiement, remboursement ni contrepartie.
        </p>
        <p>
          Ces données ne sont <strong>pas</strong> le solde réel du jeu : le site ne se connecte à aucun service du jeu et n&apos;en vérifie
          pas les valeurs. Le pseudo de jeu éventuel est déclaratif.
        </p>
        <p>
          Le site n&apos;est ni affilié, ni approuvé par Discord. Discord est une marque de ses propriétaires, citée uniquement pour
          désigner le service utilisé.
        </p>
      </>
    ),
  },
  {
    id: 'bot',
    title: 'Le bot El Zobbot',
    body: (
      <>
        <p>Le bot Discord sert à :</p>
        <ul>
          <li>synchroniser les membres et leurs rôles avec le site ;</li>
          <li>
            répondre à des commandes slash (profil, classement, banque, enregistrement de recettes et dépenses virtuelles), réservées selon
            vos droits ;
          </li>
          <li>publier, modifier ou retirer dans un salon choisi les annonces que les administrateurs décident d&apos;y diffuser.</li>
        </ul>
        <p>
          Le bot ne lit pas le contenu des messages du serveur, n&apos;envoie pas de message privé non sollicité et ne crée ni
          n&apos;attribue de rôle. Les réponses aux commandes sont privées par défaut. Les actions qui modifient des données demandent une
          confirmation.
        </p>
      </>
    ),
  },
  {
    id: 'regles',
    title: 'Règles d’utilisation',
    body: (
      <>
        <p>Il est interdit de :</p>
        <ul>
          <li>
            contourner les contrôles d&apos;accès, tenter d&apos;obtenir des droits que vous n&apos;avez pas ou accéder aux données
            d&apos;un autre membre sans y être autorisé ;
          </li>
          <li>perturber le service (requêtes abusives, automatisation non autorisée, tentative d&apos;intrusion) ;</li>
          <li>
            saisir des informations fausses, injurieuses, personnelles sur des tiers ou contraires à la loi dans les champs libres
            (présentation, commentaires, annonces) ;
          </li>
          <li>utiliser le service d&apos;une manière contraire aux conditions et règles de Discord.</li>
        </ul>
        <p>
          L&apos;éditeur peut suspendre l&apos;accès d&apos;un compte en cas d&apos;abus, indépendamment de l&apos;exclusion éventuelle du
          serveur Discord.
        </p>
      </>
    ),
  },
  {
    id: 'historique',
    title: 'Historique et intégrité des données',
    body: (
      <p>
        Pour garantir la fiabilité du suivi, l&apos;historique des opérations (contributions, dépenses, mouvements de la banque) et le
        journal d&apos;audit sont tenus en <strong>ajout seul</strong> : une erreur se corrige par une écriture de correction ou
        d&apos;annulation motivée, jamais par effacement silencieux. Les modalités de demande de suppression de vos données personnelles
        sont décrites dans la <a href="/confidentialite#droits">politique de confidentialité</a>.
      </p>
    ),
  },
  {
    id: 'disponibilite',
    title: 'Disponibilité et responsabilité',
    body: (
      <>
        <p>
          Le service est fourni <strong>tel quel</strong>, gratuitement, sans engagement de disponibilité ni de résultat. Il peut être
          interrompu, modifié ou arrêté à tout moment, notamment en cas de maintenance, de panne de l&apos;hébergeur ou
          d&apos;indisponibilité de Discord.
        </p>
        <p>
          Dans la limite permise par la loi, l&apos;éditeur n&apos;est pas responsable des pertes liées à l&apos;usage de ressources
          virtuelles, à une interruption du service ou à une décision prise sur la base des données affichées. Les droits que la loi ne
          permet pas d&apos;écarter sont préservés.
        </p>
      </>
    ),
  },
  {
    id: 'evolution',
    title: 'Modification et contact',
    body: (
      <>
        <p>
          Ces conditions peuvent évoluer ; la date de dernière mise à jour figure en tête de page. L&apos;usage du service après
          modification vaut acceptation de la nouvelle version.
        </p>
        <p>
          Pour toute question, utilisez le contact de l&apos;éditeur indiqué ci-dessus. Les traitements de données personnelles sont décrits
          dans la <a href="/confidentialite">politique de confidentialité</a>.
        </p>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Conditions d’utilisation"
      intro="Règles d’usage du site ROB RUN / El Zobiom et du bot Discord El Zobbot, réservés aux membres du serveur Discord du clan."
      sections={sections}
    />
  );
}
