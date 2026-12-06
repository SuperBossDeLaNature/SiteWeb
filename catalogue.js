// Rangement du site en dossiers : promo > quadrimestre > (UE) > matière.
// Pour ajouter une promo : une ligne dans QUIZ_PROMOS, puis promo/quad/ue sur chaque matière
// (dans le fichier de questions généré, ou dans le tableau RANGEMENT ci-dessous).
window.QUIZ_PROMOS = [
  { id: 'med-ma1',  name: 'Médecine · MA1',    icon: '🩺', color: '#818cf8' },
  { id: 'dent-ma1', name: 'Dentisterie · MA1', icon: '🦷', color: '#34d399' },
];
// Paquets Anki proposés au téléchargement (bouton « Paquets Anki » de l'accueil).
window.ANKI_DECKS = [
  { file: 'anki/Master_Medecine_ma1.apkg',    name: 'Master Médecine ma1.apkg',    label: 'Médecine · MA1',    icon: '🩺', size: '1,7 Mo' },
  { file: 'anki/Master_dentisterie_ma1.apkg', name: 'Master dentisterie ma1.apkg', label: 'Dentisterie · MA1', icon: '🦷', size: '0,6 Mo' },
];
(function(){
  // Matières de médecine générées avant l'ajout des dossiers : promo, quadrimestre et UE.
  const MED = { promo: 'med-ma1', quad: 'Q1' };
  const RANGEMENT = {
    endo: 'Endo-Métabo-Nutri', metabo: 'Endo-Métabo-Nutri', nutri: 'Endo-Métabo-Nutri',
    neph: 'Uro-Néphro', uro: 'Uro-Néphro',
    radio: 'Radio', mn: 'Radio',
    chirg: 'Chir', ortho: 'Chir', plast: 'Chir',
    neuro: 'Neuro', nchir: 'Neuro', nphys: 'Neuro', npsy: 'Neuro', nped: 'Neuro',
  };
  const fill = x => {
    if (!x.promo && RANGEMENT[x.key] !== undefined) Object.assign(x, MED, { ue: x.ue || RANGEMENT[x.key] });
    if (!x.promo) Object.assign(x, MED);
  };
  (window.QUIZ_THEMES || []).forEach(fill);
  (window.REVISION_INDEX || []).forEach(fill);
})();
