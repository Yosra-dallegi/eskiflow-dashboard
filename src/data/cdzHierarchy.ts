// Table hiérarchique CDZ / Superviseurs / Prévendeurs Vilavi
export interface CdzMember {
  email: string;
  nom: string;
  role: 'CDZ' | 'SUP' | 'PRV';
  codePrv?: string;
}

export interface CdzProfile {
  email: string;
  name: string;
  aliases: string[];
  teamEmails: string[];
  supervisors: string[];
  prvs: { code: string; nom: string }[];
  members: CdzMember[];
}

export const CDZ_LIST: CdzProfile[] = [
  {
    email: 'mohamed.jouini@vilavi.tn',
    name: 'JOUINI MOHAMED',
    aliases: ['JOUINI MOHAMED', 'MOHAMED JOUINI', 'JOUINI MOHAMED '],
    teamEmails: [
      'mohamed.jouini@vilavi.tn',
      'ahmed.trabelsi@vilavi.tn',
      'dhia.manai@vilavi.tn',
      'aymen.amdouni@vilavi.tn',
      'seif.ayari@vilavi.tn',
      'issam.saidi@vilavi.tn',
      'chokri.zghidi@vilavi.tn',
      'sami.mezzi@vilavi.tn'
    ],
    supervisors: [
      'AHMED TRABELSI',
      'AMDOUNI AYMEN',
      'SAIF AYARI',
      'ISSAM SAIDI_BIS',
      'ZGHIDI CHOKRI',
      'MEZZI SAMI'
    ],
    prvs: [
      { code: 'PRV03', nom: 'DHIA MANAI' },
      { code: 'PRV06', nom: '' },
      { code: 'PRV01', nom: 'CHOKRI ZGHIDI' },
      { code: 'PRV04', nom: 'SLIM OUERGHEMMI' }
    ],
    members: [
      { email: 'mohamed.jouini@vilavi.tn', nom: 'JOUINI MOHAMED', role: 'CDZ', codePrv: '' },
      { email: 'ahmed.trabelsi@vilavi.tn', nom: 'AHMED TRABELSI', role: 'SUP', codePrv: '' },
      { email: 'dhia.manai@vilavi.tn', nom: 'DHIA MANAI', role: 'PRV', codePrv: 'PRV03' },
      { email: 'ahmed.trabelsi@vilavi.tn', nom: 'CHOKRI ZGHIDI', role: 'PRV', codePrv: 'PRV01' },
      { email: 'ahmed.trabelsi@vilavi.tn', nom: 'SLIM OUERGHEMMI', role: 'PRV', codePrv: 'PRV04' },
      { email: 'aymen.amdouni@vilavi.tn', nom: 'AMDOUNI AYMEN', role: 'SUP', codePrv: '' },
      { email: 'seif.ayari@vilavi.tn', nom: 'SAIF AYARI', role: 'SUP', codePrv: '' },
      { email: 'issam.saidi@vilavi.tn', nom: 'ISSAM SAIDI_BIS', role: 'SUP', codePrv: '' },
      { email: 'chokri.zghidi@vilavi.tn', nom: 'ZGHIDI CHOKRI', role: 'SUP', codePrv: '' },
      { email: 'sami.mezzi@vilavi.tn', nom: 'MEZZI SAMI', role: 'SUP', codePrv: '' }
    ]
  },
  {
    email: 'mourad.hasnaoui@vilavi.tn',
    name: 'MOURAD HASNAOUI',
    aliases: ['MOURAD HASNAOUI', 'HASNAOUI MOURAD', 'MOURAD HASNAOUI '],
    teamEmails: [
      'mourad.hasnaoui@vilavi.tn',
      'issam.saidi@vilavi.tn',
      'chokri.zghidi@vilavi.tn',
      'sami.mezzi@vilavi.tn'
    ],
    supervisors: [
      'ISSAM SAIDI',
      'ZGHIDI CHOKRI_BIS',
      'MEZZI SAMI_BIS',
      'MOURAD HASNAOUI'
    ],
    prvs: [
      { code: 'PRV07', nom: 'ISSAM SAIDI' },
      { code: 'PRV02', nom: 'MOURAD HASNAOUI' }
    ],
    members: [
      { email: 'mourad.hasnaoui@vilavi.tn', nom: 'MOURAD HASNAOUI', role: 'CDZ', codePrv: 'PRV02' },
      { email: 'issam.saidi@vilavi.tn', nom: 'ISSAM SAIDI', role: 'SUP', codePrv: 'PRV07' },
      { email: 'chokri.zghidi@vilavi.tn', nom: 'ZGHIDI CHOKRI_BIS', role: 'SUP', codePrv: '' },
      { email: 'sami.mezzi@vilavi.tn', nom: 'MEZZI SAMI_BIS', role: 'SUP', codePrv: '' }
    ]
  },
  {
    email: 'fahmi.soudani@vilavi.tn',
    name: 'SOUDANI FAHMI',
    aliases: ['SOUDANI FAHMI', 'FAHMI SOUDANI', 'SOUDANI FAHMI '],
    teamEmails: [
      'fahmi.soudani@vilavi.tn',
      'seif.ayari@vilavi.tn',
      'wajdi.kalaii@vilavi.tn',
      'ahmed.trabelsi@vilavi.tn'
    ],
    supervisors: [
      'SAIF AYARI_BIS',
      'WAJDI KALAII',
      'AHMED TRABELSI_BIS',
      'SOUDANI FAHMI'
    ],
    prvs: [],
    members: [
      { email: 'fahmi.soudani@vilavi.tn', nom: 'SOUDANI FAHMI', role: 'CDZ', codePrv: '' },
      { email: 'seif.ayari@vilavi.tn', nom: 'SAIF AYARI_BIS', role: 'SUP', codePrv: '' },
      { email: 'wajdi.kalaii@vilavi.tn', nom: 'WAJDI KALAII', role: 'SUP', codePrv: '' },
      { email: 'ahmed.trabelsi@vilavi.tn', nom: 'AHMED TRABELSI_BIS', role: 'SUP', codePrv: '' }
    ]
  },
  {
    email: 'tarak.boukottaya@vilavi.tn',
    name: 'BOUKOTTAYA TAREK',
    aliases: [
      'BOUKOTTAYA TAREK', 'TAREK BOUKOTTAYA', 'BOUKOTTAYA TAREK ',
      'TARAK BOUKATAYA', 'BOUKATAYA TARAK', 'TARAK BOUKOTTAYA', 'BOUKOTTAYA TARAK',
      'BOUKATAYA', 'BOUKOTTAYA', 'TARAK BOUKOTAYA', 'BOUKOTAYA TARAK'
    ],
    teamEmails: [
      'tarak.boukottaya@vilavi.tn',
      'wajih.arwa@vilavi.tn',
      'omar.hrichi@vilavi.tn'
    ],
    supervisors: [
      'ARWA WAJIH',
      'WAJIH ARWA',
      'HRICHI OMAR',
      'OMAR HRICHI',
      'BOUKOTTAYA TAREK',
      'TARAK BOUKATAYA',
      'TARAK BOUKOTTAYA',
      'wajih.arwa@vilavi.tn',
      'omar.hrichi@vilavi.tn',
      'tarak.boukottaya@vilavi.tn'
    ],
    prvs: [],
    members: [
      { email: 'tarak.boukottaya@vilavi.tn', nom: 'BOUKOTTAYA TAREK', role: 'CDZ', codePrv: '' },
      { email: 'wajih.arwa@vilavi.tn', nom: 'ARWA WAJIH', role: 'SUP', codePrv: '' },
      { email: 'omar.hrichi@vilavi.tn', nom: 'HRICHI OMAR', role: 'SUP', codePrv: '' }
    ]
  },
  {
    email: 'sami.ez@vilavi.tn',
    name: 'EZZAR SAMI',
    aliases: ['EZZAR SAMI', 'SAMI EZZAR', 'EZZAR SAMI '],
    teamEmails: [
      'sami.ez@vilavi.tn',
      'maher.ayeb@vilavi.tn',
      'ahmed.amara@vilavi.tn',
      'hamza.miled@vilavi.tn',
      'omar.hrichi@vilavi.tn'
    ],
    supervisors: [
      'MAHER AYEB',
      'AMARA MOHAMED AHMED',
      'MILED HAMZA',
      'HRICHI OMAR_BIS',
      'EZZAR SAMI'
    ],
    prvs: [],
    members: [
      { email: 'sami.ez@vilavi.tn', nom: 'EZZAR SAMI', role: 'CDZ', codePrv: '' },
      { email: 'maher.ayeb@vilavi.tn', nom: 'MAHER AYEB', role: 'SUP', codePrv: '' },
      { email: 'ahmed.amara@vilavi.tn', nom: 'AMARA MOHAMED AHMED', role: 'SUP', codePrv: '' },
      { email: 'hamza.miled@vilavi.tn', nom: 'MILED HAMZA', role: 'SUP', codePrv: '' },
      { email: 'omar.hrichi@vilavi.tn', nom: 'HRICHI OMAR_BIS', role: 'SUP', codePrv: '' }
    ]
  },
  {
    email: 'debeghi.lotfi@vilavi.tn',
    name: 'DABEGHI LOTFI',
    aliases: ['DABEGHI LOTFI', 'LOTFI DABEGHI', 'LOTFI DEBEGHI', 'DEBEGHI LOTFI', 'Dabeghi lotfi', 'debeghi lotfi'],
    teamEmails: [
      'debeghi.lotfi@vilavi.tn',
      'mohamed.rebah@vilavi.tn',
      'maher.benmansour@vilavi.tn'
    ],
    supervisors: [
      'REBAH MOHAMED',
      'MAHER BEN MANSOUR',
      'BEN MANSOUR MAHER',
      'DABEGHI LOTFI',
      'LOTFI DEBEGHI'
    ],
    prvs: [
      { code: 'PRV13', nom: 'Ben Mansour Maher' }
    ],
    members: [
      { email: 'debeghi.lotfi@vilavi.tn', nom: 'DABEGHI LOTFI', role: 'CDZ', codePrv: '' },
      { email: 'mohamed.rebah@vilavi.tn', nom: 'REBAH MOHAMED', role: 'SUP', codePrv: '' },
      { email: 'maher.benmansour@vilavi.tn', nom: 'BEN MANSOUR MAHER', role: 'SUP', codePrv: 'PRV13' }
    ]
  },
  {
    email: 'abdelmajid.chouchene@vilavi.tn',
    name: 'CHOUCHENE ABDELMAJID',
    aliases: ['CHOUCHENE ABDELMAJID', 'ABDELMAJID CHOUCHENE', 'CHOUCHENE ABDELMAJID '],
    teamEmails: [
      'abdelmajid.chouchene@vilavi.tn',
      'anis.kouki@vilavi.tn',
      'aymen.amdouni@vilavi.tn',
      'wajih.arwa@vilavi.tn'
    ],
    supervisors: [
      'KOUKI ANIS',
      'AMDOUNI AYMEN_BIS',
      'ARWA WAJIH_BIS',
      'CHOUCHENE ABDELMAJID'
    ],
    prvs: [],
    members: [
      { email: 'abdelmajid.chouchene@vilavi.tn', nom: 'CHOUCHENE ABDELMAJID', role: 'CDZ', codePrv: '' },
      { email: 'anis.kouki@vilavi.tn', nom: 'KOUKI ANIS', role: 'SUP', codePrv: '' },
      { email: 'aymen.amdouni@vilavi.tn', nom: 'AMDOUNI AYMEN_BIS', role: 'SUP', codePrv: '' },
      { email: 'wajih.arwa@vilavi.tn', nom: 'ARWA WAJIH_BIS', role: 'SUP', codePrv: '' }
    ]
  }
];

export const EMAIL_TO_NAME: Record<string, string> = {
  'yosra.dallegi@vilavi.tn': 'Yosra Dallegi',
  'yosra.dallgi@vilavi.tn': 'Yosra Dallegi',
  'rafik.khefifi@vilavi.tn': 'Rafik Khefifi',
  'oubaiedallah.woissoissi@vilavi.tn': 'Oubaiedallah Woissoissi',
  'sofiene.gafsi@vilavi.tn': 'Sofiene Gafsi',
  'adnen.belhadjyahia@vilavi.tn': 'Adnen Belhadj Yahia',
  'mohamed.jouini@vilavi.tn': 'JOUINI MOHAMED',
  'ahmed.trabelsi@vilavi.tn': 'AHMED TRABELSI',
  'dhia.manai@vilavi.tn': 'DHIA MANAI',
  'aymen.amdouni@vilavi.tn': 'AMDOUNI AYMEN',
  'mourad.hasnaoui@vilavi.tn': 'MOURAD HASNAOUI',
  'issam.saidi@vilavi.tn': 'ISSAM SAIDI',
  'chokri.zghidi@vilavi.tn': 'ZGHIDI CHOKRI',
  'sami.mezzi@vilavi.tn': 'MEZZI SAMI',
  'seif.ayari@vilavi.tn': 'SAIF AYARI',
  'fahmi.soudani@vilavi.tn': 'SOUDANI FAHMI',
  'wajdi.kalaii@vilavi.tn': 'WAJDI KALAII',
  'tarak.boukottaya@vilavi.tn': 'BOUKOTTAYA TAREK',
  'wajih.arwa@vilavi.tn': 'ARWA WAJIH',
  'omar.hrichi@vilavi.tn': 'HRICHI OMAR',
  'sami.ez@vilavi.tn': 'EZZAR SAMI',
  'maher.ayeb@vilavi.tn': 'MAHER AYEB',
  'ahmed.amara@vilavi.tn': 'AMARA MOHAMED AHMED',
  'hamza.miled@vilavi.tn': 'MILED HAMZA',
  'debeghi.lotfi@vilavi.tn': 'DABEGHI LOTFI',
  'mohamed.rebah@vilavi.tn': 'REBAH MOHAMED',
  'maher.benmansour@vilavi.tn': 'BEN MANSOUR MAHER',
  'abdelmajid.chouchene@vilavi.tn': 'CHOUCHENE ABDELMAJID',
  'anis.kouki@vilavi.tn': 'KOUKI ANIS',
  'zaineb.zarrouki@vilavi.tn': 'Zaineb Zarrouki',
  'bechir.h@vilavi.tn': 'Bechir H',
  'tawef.khlifi@vilavi.tn': 'Tawef Khlifi'
};

// =========================================================================
// TABLE OFFICIELLE D'AFFECTATION SUPERVISEURS -> CHEFS DE ZONE (CDZ)
// =========================================================================
export const SUPERVISOR_TO_CDZ: Record<string, { cdzEmail: string; cdzName: string }> = {
  // Mohamed Jouini
  'mohamed.jouini@vilavi.tn': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'ahmed.trabelsi@vilavi.tn': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'aymen.amdouni@vilavi.tn': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'seif.ayari@vilavi.tn': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'chokri.zghidi@vilavi.tn': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'sami.mezzi@vilavi.tn': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'AHMED TRABELSI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'AMDOUNI AYMEN': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'AYMEN AMDOUNI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'SAIF AYARI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'SEIF AYARI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'ISSAM SAIDI_BIS': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'ZGHIDI CHOKRI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'CHOKRI ZGHIDI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'MEZZI SAMI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'SAMI MEZZI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'JOUINI MOHAMED': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },
  'MOHAMED JOUINI': { cdzEmail: 'mohamed.jouini@vilavi.tn', cdzName: 'JOUINI MOHAMED' },

  // Mourad Hasnaoui
  'mourad.hasnaoui@vilavi.tn': { cdzEmail: 'mourad.hasnaoui@vilavi.tn', cdzName: 'MOURAD HASNAOUI' },
  'issam.saidi@vilavi.tn': { cdzEmail: 'mourad.hasnaoui@vilavi.tn', cdzName: 'MOURAD HASNAOUI' },
  'ISSAM SAIDI': { cdzEmail: 'mourad.hasnaoui@vilavi.tn', cdzName: 'MOURAD HASNAOUI' },
  'ZGHIDI CHOKRI_BIS': { cdzEmail: 'mourad.hasnaoui@vilavi.tn', cdzName: 'MOURAD HASNAOUI' },
  'MEZZI SAMI_BIS': { cdzEmail: 'mourad.hasnaoui@vilavi.tn', cdzName: 'MOURAD HASNAOUI' },
  'MOURAD HASNAOUI': { cdzEmail: 'mourad.hasnaoui@vilavi.tn', cdzName: 'MOURAD HASNAOUI' },
  'HASNAOUI MOURAD': { cdzEmail: 'mourad.hasnaoui@vilavi.tn', cdzName: 'MOURAD HASNAOUI' },

  // Fahmi Soudani
  'fahmi.soudani@vilavi.tn': { cdzEmail: 'fahmi.soudani@vilavi.tn', cdzName: 'SOUDANI FAHMI' },
  'wajdi.kalaii@vilavi.tn': { cdzEmail: 'fahmi.soudani@vilavi.tn', cdzName: 'SOUDANI FAHMI' },
  'SAIF AYARI_BIS': { cdzEmail: 'fahmi.soudani@vilavi.tn', cdzName: 'SOUDANI FAHMI' },
  'WAJDI KALAII': { cdzEmail: 'fahmi.soudani@vilavi.tn', cdzName: 'SOUDANI FAHMI' },
  'AHMED TRABELSI_BIS': { cdzEmail: 'fahmi.soudani@vilavi.tn', cdzName: 'SOUDANI FAHMI' },
  'SOUDANI FAHMI': { cdzEmail: 'fahmi.soudani@vilavi.tn', cdzName: 'SOUDANI FAHMI' },
  'FAHMI SOUDANI': { cdzEmail: 'fahmi.soudani@vilavi.tn', cdzName: 'SOUDANI FAHMI' },

  // Tarek Boukottaya
  'ARWA WAJIH': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'WAJIH ARWA': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'HRICHI OMAR': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'OMAR HRICHI': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'BOUKOTTAYA TAREK': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'TARAK BOUKOTTAYA': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'TARAK BOUKATAYA': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'BOUKATAYA TARAK': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'TARAK BOUKOTAYA': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'BOUKOTAYA TARAK': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'BOUKATAYA': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'BOUKOTTAYA': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'tarak.boukottaya@vilavi.tn': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'wajih.arwa@vilavi.tn': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },
  'omar.hrichi@vilavi.tn': { cdzEmail: 'tarak.boukottaya@vilavi.tn', cdzName: 'BOUKOTTAYA TAREK' },

  // Sami Ezzar
  'sami.ez@vilavi.tn': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'hamza.miled@vilavi.tn': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'maher.ayeb@vilavi.tn': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'ahmed.amara@vilavi.tn': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'MAHER AYEB': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'AMARA MOHAMED AHMED': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'AHMED AMARA': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'MILED HAMZA': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'HAMZA MILED': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'HRICHI OMAR_BIS': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'EZZAR SAMI': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },
  'SAMI EZZAR': { cdzEmail: 'sami.ez@vilavi.tn', cdzName: 'EZZAR SAMI' },

  // Lotfi Debeghi
  'debeghi.lotfi@vilavi.tn': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },
  'mohamed.rebah@vilavi.tn': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },
  'maher.benmansour@vilavi.tn': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },
  'REBAH MOHAMED': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },
  'MOHAMED REBAH': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },
  'MAHER BEN MANSOUR': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },
  'BEN MANSOUR MAHER': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },
  'DABEGHI LOTFI': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },
  'LOTFI DEBEGHI': { cdzEmail: 'debeghi.lotfi@vilavi.tn', cdzName: 'DABEGHI LOTFI' },

  // Abdelmajid Chouchene
  'abdelmajid.chouchene@vilavi.tn': { cdzEmail: 'abdelmajid.chouchene@vilavi.tn', cdzName: 'CHOUCHENE ABDELMAJID' },
  'anis.kouki@vilavi.tn': { cdzEmail: 'abdelmajid.chouchene@vilavi.tn', cdzName: 'CHOUCHENE ABDELMAJID' },
  'KOUKI ANIS': { cdzEmail: 'abdelmajid.chouchene@vilavi.tn', cdzName: 'CHOUCHENE ABDELMAJID' },
  'ANIS KOUKI': { cdzEmail: 'abdelmajid.chouchene@vilavi.tn', cdzName: 'CHOUCHENE ABDELMAJID' },
  'AMDOUNI AYMEN_BIS': { cdzEmail: 'abdelmajid.chouchene@vilavi.tn', cdzName: 'CHOUCHENE ABDELMAJID' },
  'ARWA WAJIH_BIS': { cdzEmail: 'abdelmajid.chouchene@vilavi.tn', cdzName: 'CHOUCHENE ABDELMAJID' },
  'CHOUCHENE ABDELMAJID': { cdzEmail: 'abdelmajid.chouchene@vilavi.tn', cdzName: 'CHOUCHENE ABDELMAJID' },
  'ABDELMAJID CHOUCHENE': { cdzEmail: 'abdelmajid.chouchene@vilavi.tn', cdzName: 'CHOUCHENE ABDELMAJID' }
};

/**
 * Retrouve le CDZ correspondant à un nom de superviseur ou à une zone
 */
export function getCdzForSupervisor(supervisorOrChef?: string): { cdzEmail: string; cdzName: string } | undefined {
  if (!supervisorOrChef) return undefined;
  const s = supervisorOrChef.trim().toUpperCase();
  if (!s) return undefined;
  if (SUPERVISOR_TO_CDZ[s]) return SUPERVISOR_TO_CDZ[s];
  const sNoParens = s.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  if (SUPERVISOR_TO_CDZ[sNoParens]) return SUPERVISOR_TO_CDZ[sNoParens];
  const sTokens = new Set(sNoParens.split(/[\s,;\/\-_]+/).filter((t) => t.length > 0 && t !== 'BIS'));
  for (const [key, val] of Object.entries(SUPERVISOR_TO_CDZ)) {
    if (s === key || sNoParens === key) return val;
    const keyTokens = key.replace(/\([^)]*\)/g, ' ').split(/[\s,;\/\-_]+/).filter((t) => t.length > 0 && t !== 'BIS');
    if (keyTokens.length >= 2 && keyTokens.every((t) => sTokens.has(t))) {
      return val;
    }
  }
  return undefined;
}

export type ModuleKey = 'pOverview' | 'pFrigos' | 'pVisites' | 'pInventaire';

// Accès strictement confidentiel : Yosra Dallegi, Oubaiedallah Woissoissi, Sofiene Gafsi et Adnen Belhadj Yahia
export const CONFIDENTIEL_VISITE_EMAILS: string[] = [
  'yosra.dallegi@vilavi.tn',
  'yosra.dallgi@vilavi.tn',
  'oubaiedallah.woissoissi@vilavi.tn',
  'sofiene.gafsi@vilavi.tn',
  'adnen.belhadjyahia@vilavi.tn'
];

export const INVENTAIRE_DIRECTEUR_EMAILS: string[] = [
  'yosra.dallegi@vilavi.tn',
  'yosra.dallgi@vilavi.tn',
  'sofiene.gafsi@vilavi.tn',
  'adnen.belhadjyahia@vilavi.tn',
  'oubaiedallah.woissoissi@vilavi.tn'
];

export const INVENTAIRE_LOGISTIQUE_EMAILS: string[] = [
  'bechir.h@vilavi.tn',
  'tawef.khlifi@vilavi.tn',
  'zaineb.zarrouki@vilavi.tn'
];

export function isVisitesConfidentialAuthorized(accessMode?: string | null): boolean {
  if (!accessMode) return false;
  return CONFIDENTIEL_VISITE_EMAILS.includes(accessMode.trim().toLowerCase());
}

export function isInventaireAuthorized(
  accessMode?: string | null,
  customPermissions?: Record<string, CdzPermissions>
): boolean {
  if (!accessMode) return false;
  const em = accessMode.trim().toLowerCase();
  if (INVENTAIRE_DIRECTEUR_EMAILS.includes(em) || INVENTAIRE_LOGISTIQUE_EMAILS.includes(em)) return true;
  const userPerm = customPermissions && Object.prototype.hasOwnProperty.call(customPermissions, em)
    ? customPermissions[em]
    : DEFAULT_CDZ_PERMISSIONS[em];
  return Boolean(userPerm?.allowedModules?.includes('pInventaire'));
}

export const ALL_MODULES: { key: ModuleKey; label: string; icon: string; desc: string }[] = [
  { key: 'pOverview', label: 'Suivi des Tâches', icon: 'tasks', desc: 'Performance commerciale, avancement et cartographie' },
  { key: 'pFrigos', label: 'Suivi des Frigos', icon: 'frigos', desc: 'Parc de matériel, conformité GPS et détection des risques' },
  { key: 'pInventaire', label: 'Inventaire Frigos (Direction & Logistique)', icon: 'inventaire', desc: 'État technique dépôt, diagnostics interne/externe et pannes' }
];

export interface CdzPermissions {
  allowedModules: ModuleKey[];
  allowedTeamEmails: string[];
  isGlobalManager?: boolean;
  nom?: string;
  role?: string;
}

export interface SupervisorProfile {
  email: string;
  nom: string;
  cdzEmail: string;
  cdzName: string;
  /** Noms utilisés dans les colonnes Superviseur des données Excel */
  nomVariants: string[];
}

export interface Collaborateur {
  email: string;
  nom: string;
  role: 'CDZ' | 'SUP' | 'PRV' | 'Direction' | 'Back-Office' | 'Service Logistique';
}

export const ALL_COLLABORATORS: Collaborateur[] = [
  // CDZs
  { email: 'mohamed.jouini@vilavi.tn', nom: 'JOUINI MOHAMED', role: 'CDZ' },
  { email: 'mourad.hasnaoui@vilavi.tn', nom: 'MOURAD HASNAOUI', role: 'CDZ' },
  { email: 'fahmi.soudani@vilavi.tn', nom: 'SOUDANI FAHMI', role: 'CDZ' },
  { email: 'tarak.boukottaya@vilavi.tn', nom: 'BOUKOTTAYA TAREK', role: 'CDZ' },
  { email: 'sami.ez@vilavi.tn', nom: 'EZZAR SAMI', role: 'CDZ' },
  { email: 'debeghi.lotfi@vilavi.tn', nom: 'DABEGHI LOTFI', role: 'CDZ' },
  { email: 'abdelmajid.chouchene@vilavi.tn', nom: 'CHOUCHENE ABDELMAJID', role: 'CDZ' },

  // Superviseurs et comptes BIS
  { email: 'ahmed.trabelsi@vilavi.tn', nom: 'AHMED TRABELSI', role: 'SUP' },
  { email: 'ahmed.trabelsi@vilavi.tn', nom: 'AHMED TRABELSI_BIS (Soudani)', role: 'SUP' },
  { email: 'aymen.amdouni@vilavi.tn', nom: 'AMDOUNI AYMEN', role: 'SUP' },
  { email: 'aymen.amdouni@vilavi.tn', nom: 'AMDOUNI AYMEN_BIS (Chouchene)', role: 'SUP' },
  { email: 'seif.ayari@vilavi.tn', nom: 'SAIF AYARI', role: 'SUP' },
  { email: 'seif.ayari@vilavi.tn', nom: 'SAIF AYARI_BIS (Soudani)', role: 'SUP' },
  { email: 'issam.saidi@vilavi.tn', nom: 'ISSAM SAIDI', role: 'SUP' },
  { email: 'issam.saidi@vilavi.tn', nom: 'ISSAM SAIDI_BIS (Jouini)', role: 'SUP' },
  { email: 'chokri.zghidi@vilavi.tn', nom: 'ZGHIDI CHOKRI', role: 'SUP' },
  { email: 'chokri.zghidi@vilavi.tn', nom: 'ZGHIDI CHOKRI_BIS (Hasnaoui)', role: 'SUP' },
  { email: 'sami.mezzi@vilavi.tn', nom: 'MEZZI SAMI', role: 'SUP' },
  { email: 'sami.mezzi@vilavi.tn', nom: 'MEZZI SAMI_BIS (Hasnaoui)', role: 'SUP' },
  { email: 'wajdi.kalaii@vilavi.tn', nom: 'WAJDI KALAII', role: 'SUP' },
  { email: 'wajih.arwa@vilavi.tn', nom: 'ARWA WAJIH', role: 'SUP' },
  { email: 'omar.hrichi@vilavi.tn', nom: 'HRICHI OMAR', role: 'SUP' },
  { email: 'omar.hrichi@vilavi.tn', nom: 'HRICHI OMAR_BIS (Chouchene)', role: 'SUP' },
  { email: 'maher.ayeb@vilavi.tn', nom: 'MAHER AYEB', role: 'SUP' },
  { email: 'ahmed.amara@vilavi.tn', nom: 'AMARA MOHAMED AHMED', role: 'SUP' },
  { email: 'hamza.miled@vilavi.tn', nom: 'MILED HAMZA', role: 'SUP' },
  { email: 'mohamed.rebah@vilavi.tn', nom: 'REBAH MOHAMED', role: 'SUP' },
  { email: 'maher.benmansour@vilavi.tn', nom: 'BEN MANSOUR MAHER (PRV13)', role: 'SUP' },
  { email: 'anis.kouki@vilavi.tn', nom: 'KOUKI ANIS', role: 'SUP' },

  // Prévendeurs
  { email: 'dhia.manai@vilavi.tn', nom: 'DHIA MANAI (PRV03)', role: 'PRV' },
  { email: 'ahmed.trabelsi@vilavi.tn', nom: 'CHOKRI ZGHIDI (PRV01)', role: 'PRV' },
  { email: 'ahmed.trabelsi@vilavi.tn', nom: 'SLIM OUERGHEMMI (PRV04)', role: 'PRV' },

  // Direction & Managers
  { email: 'yosra.dallegi@vilavi.tn', nom: 'Yosra Dallegi', role: 'Direction' },
  { email: 'yosra.dallgi@vilavi.tn', nom: 'Yosra Dallegi', role: 'Direction' },
  { email: 'oubaiedallah.woissoissi@vilavi.tn', nom: 'Oubaiedallah Woissoissi', role: 'Direction' },
  { email: 'sofiene.gafsi@vilavi.tn', nom: 'Sofiene Gafsi', role: 'Direction' },
  { email: 'adnen.belhadjyahia@vilavi.tn', nom: 'Adnen Belhadj Yahia', role: 'Direction' },
  { email: 'rafik.khefifi@vilavi.tn', nom: 'Rafik Khefifi', role: 'Direction' },
  { email: 'zaineb.zarrouki@vilavi.tn', nom: 'Zaineb Zarrouki', role: 'Back-Office' },
  { email: 'bechir.h@vilavi.tn', nom: 'Bechir H', role: 'Service Logistique' },
  { email: 'tawef.khlifi@vilavi.tn', nom: 'Tawef Khlifi', role: 'Service Logistique' }
];

export const DEFAULT_CDZ_PERMISSIONS: Record<string, CdzPermissions> = {
  'mohamed.jouini@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos'],
    allowedTeamEmails: [
      'ahmed.trabelsi@vilavi.tn',
      'aymen.amdouni@vilavi.tn',
      'chokri.zghidi@vilavi.tn',
      'dhia.manai@vilavi.tn',
      'issam.saidi@vilavi.tn',
      'mohamed.jouini@vilavi.tn',
      'sami.mezzi@vilavi.tn',
      'seif.ayari@vilavi.tn'
    ]
  },
  'mourad.hasnaoui@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos'],
    allowedTeamEmails: [
      'chokri.zghidi@vilavi.tn',
      'issam.saidi@vilavi.tn',
      'mourad.hasnaoui@vilavi.tn',
      'sami.mezzi@vilavi.tn'
    ]
  },
  'fahmi.soudani@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos'],
    allowedTeamEmails: [
      'ahmed.trabelsi@vilavi.tn',
      'fahmi.soudani@vilavi.tn',
      'seif.ayari@vilavi.tn',
      'wajdi.kalaii@vilavi.tn'
    ]
  },
  'tarak.boukottaya@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos'],
    allowedTeamEmails: [
      'omar.hrichi@vilavi.tn',
      'tarak.boukottaya@vilavi.tn',
      'wajih.arwa@vilavi.tn'
    ]
  },
  'sami.ez@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos'],
    allowedTeamEmails: [
      'ahmed.amara@vilavi.tn',
      'hamza.miled@vilavi.tn',
      'maher.ayeb@vilavi.tn',
      'omar.hrichi@vilavi.tn',
      'sami.ez@vilavi.tn'
    ]
  },
  'debeghi.lotfi@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos'],
    allowedTeamEmails: [
      'debeghi.lotfi@vilavi.tn',
      'maher.benmansour@vilavi.tn',
      'mohamed.rebah@vilavi.tn'
    ]
  },
  'abdelmajid.chouchene@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos'],
    allowedTeamEmails: [
      'abdelmajid.chouchene@vilavi.tn',
      'anis.kouki@vilavi.tn',
      'aymen.amdouni@vilavi.tn',
      'wajih.arwa@vilavi.tn',
      'omar.hrichi@vilavi.tn'
    ]
  },
  'rafik.khefifi@vilavi.tn': {
    allowedModules: ['pOverview'], // Rafik Khefifi : uniquement Suivi des Tâches
    allowedTeamEmails: [],
    isGlobalManager: true, // Vue 360° sur toutes les tâches du pays
    nom: 'Rafik Khefifi',
    role: 'Manager Opérations'
  },
  'zaineb.zarrouki@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos', 'pInventaire'],
    allowedTeamEmails: [],
    isGlobalManager: true,
    nom: 'Zaineb Zarrouki',
    role: 'Back-Office National'
  },
  'bechir.h@vilavi.tn': {
    allowedModules: ['pInventaire'],
    allowedTeamEmails: [],
    isGlobalManager: false,
    nom: 'Bechir H',
    role: 'Service Logistique'
  },
  'tawef.khlifi@vilavi.tn': {
    allowedModules: ['pInventaire'],
    allowedTeamEmails: [],
    isGlobalManager: false,
    nom: 'Tawef Khlifi',
    role: 'Service Logistique'
  }
};

export interface ManagerUser {
  email: string;
  nom: string;
  role: string;
}

export const DEFAULT_MANAGERS: ManagerUser[] = [
  { email: 'yosra.dallegi@vilavi.tn', nom: 'Yosra Dallegi', role: 'Direction Commerciale' },
  { email: 'yosra.dallgi@vilavi.tn', nom: 'Yosra Dallegi', role: 'Direction Commerciale' },
  { email: 'oubaiedallah.woissoissi@vilavi.tn', nom: 'Oubaiedallah Woissoissi', role: 'Manager Commercial' },
  { email: 'sofiene.gafsi@vilavi.tn', nom: 'Sofiene Gafsi', role: 'Direction Générale' },
  { email: 'adnen.belhadjyahia@vilavi.tn', nom: 'Adnen Belhadj Yahia', role: 'Direction Générale' },
  { email: 'rafik.khefifi@vilavi.tn', nom: 'Rafik Khefifi', role: 'Manager Opérations' }
];

const ADMIN_EMAILS_SET = new Set(['yosra.dallegi@vilavi.tn', 'yosra.dallgi@vilavi.tn']);

function hasOwnPerm(
  customPermissions: Record<string, CdzPermissions> | undefined,
  emailLower: string
): CdzPermissions | undefined {
  if (!customPermissions || !Object.prototype.hasOwnProperty.call(customPermissions, emailLower)) {
    return undefined;
  }
  return customPermissions[emailLower];
}

function normalizeIdentityText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeIdentity(s: string): string[] {
  return normalizeIdentityText(s)
    .replace(/\([^)]*\)/g, ' ')
    .split(/[\s,;\/\-_]+/)
    .filter((t) => t.length > 0 && t !== 'bis');
}

function matchesIdentityStrict(
  fieldVal: string | undefined,
  emailLower: string,
  variants: string[]
): boolean {
  if (!fieldVal) return false;
  const normField = normalizeIdentityText(fieldVal);
  if (!normField) return false;
  if (normField === emailLower) return true;

  const normWithoutParens = normalizeIdentityText(fieldVal.replace(/\([^)]*\)/g, ' '));
  const fieldTokens = new Set(tokenizeIdentity(fieldVal));

  for (const rawVar of variants) {
    const normVar = normalizeIdentityText(rawVar);
    if (!normVar) continue;
    if (normField === normVar || normWithoutParens === normVar) return true;

    const varTokens = tokenizeIdentity(rawVar);
    if (varTokens.length >= 2) {
      if (varTokens.every((t) => fieldTokens.has(t))) return true;
    } else if (varTokens.length === 1 && varTokens[0].length >= 4) {
      if (fieldTokens.has(varTokens[0])) return true;
    }
  }
  return false;
}

/**
 * Vérifie si une adresse email est formellement autorisée à accéder à l'application (fail-closed)
 */
export function isUserAuthorized(
  email: string,
  managersList?: ManagerUser[],
  customPermissions?: Record<string, CdzPermissions>
): boolean {
  if (!email) return false;
  const em = email.trim().toLowerCase();
  if (!em || em === 'manager') return false;
  if (ADMIN_EMAILS_SET.has(em)) return true;
  const managers = (managersList || DEFAULT_MANAGERS).map((m) => m.email.toLowerCase());
  if (managers.includes(em)) return true;
  if (CDZ_LIST.some((c) => c.email.toLowerCase() === em)) return true;
  if (SUPERVISOR_PROFILES.some((s) => s.email.toLowerCase() === em)) return true;
  if (ALL_COLLABORATORS.some((c) => c.email.toLowerCase() === em)) return true;
  if (hasOwnPerm(customPermissions, em)) return true;
  return false;
}

/**
 * Retourne le profil CDZ correspondant si l'email est un Chef de Zone
 */
export function getCdzProfile(accessMode: string): CdzProfile | null {
  if (!accessMode || accessMode.trim().toUpperCase() === 'MANAGER') return null;
  const em = accessMode.trim().toLowerCase();
  return CDZ_LIST.find((c) => c.email.toLowerCase() === em) || null;
}

/**
 * Retourne la liste des emails de l'équipe autorisée selon le mode d'accès et les permissions actives
 */
export function getAuthorizedTeamEmails(
  accessMode: string,
  customPermissions?: Record<string, CdzPermissions>,
  managerEmails?: string[]
): string[] | null {
  if (!accessMode || accessMode.trim().toUpperCase() === 'MANAGER') return [];
  const email = accessMode.trim().toLowerCase();

  const userPerm = hasOwnPerm(customPermissions, email);
  if (userPerm?.isGlobalManager === true) return null;

  const effectiveManagers = (managerEmails || DEFAULT_MANAGERS.map((m) => m.email)).map((e) => e.toLowerCase());
  if (effectiveManagers.includes(email) && (!userPerm || userPerm.isGlobalManager !== false)) {
    return null; // Accès total Managers
  }

  if (userPerm) {
    return userPerm.allowedTeamEmails;
  }

  if (DEFAULT_CDZ_PERMISSIONS[email]) {
    return DEFAULT_CDZ_PERMISSIONS[email].allowedTeamEmails;
  }

  const cdz = CDZ_LIST.find((c) => c.email.toLowerCase() === email);
  if (cdz) return cdz.teamEmails;

  if (SUPERVISOR_PROFILES.some((s) => s.email.toLowerCase() === email) || ALL_COLLABORATORS.some((c) => c.email.toLowerCase() === email)) {
    return [email];
  }

  return [];
}

/**
 * Vérifie si un module est autorisé pour un profil donné (fail-closed)
 */
export function isModuleAllowed(
  moduleKey: ModuleKey,
  accessMode: string,
  customPermissions?: Record<string, CdzPermissions>,
  managerEmails?: string[]
): boolean {
  // Le module Visite Client est strictement réservé aux comptes confidentiels
  if (moduleKey === 'pVisites') {
    return isVisitesConfidentialAuthorized(accessMode);
  }
  if (!accessMode || accessMode.trim().toUpperCase() === 'MANAGER') return false;
  const email = accessMode.trim().toLowerCase();

  // Admin exclusif
  if (ADMIN_EMAILS_SET.has(email)) return true;

  // Inventaire Frigos réservé aux Directeurs et aux comptes explicitement autorisés (Service Logistique)
  if (moduleKey === 'pInventaire') {
    return isInventaireAuthorized(email, customPermissions);
  }

  // 1. Permissions explicites (personnalisées ou par défaut)
  const userPerm = hasOwnPerm(customPermissions, email) || DEFAULT_CDZ_PERMISSIONS[email];
  if (userPerm?.allowedModules && Array.isArray(userPerm.allowedModules)) {
    return userPerm.allowedModules.includes(moduleKey);
  }

  // 2. Managers par défaut (sans restriction de modules spécifique)
  const effectiveManagers = (managerEmails || DEFAULT_MANAGERS.map((m) => m.email)).map((e) => e.toLowerCase());
  if (effectiveManagers.includes(email) && (!userPerm || userPerm.isGlobalManager !== false)) {
    return true;
  }

  // 3. Collaborateurs / CDZ / Superviseurs connus sans restriction personnalisée
  const isKnown =
    CDZ_LIST.some((c) => c.email.toLowerCase() === email) ||
    SUPERVISOR_PROFILES.some((s) => s.email.toLowerCase() === email) ||
    ALL_COLLABORATORS.some((c) => c.email.toLowerCase() === email);

  if (!isKnown) return false;
  return moduleKey === 'pOverview' || moduleKey === 'pFrigos';
}

/**
 * Vérifie si un visiteur / commercial est visible selon le mode d'accès
 */
export function isVisitorVisible(
  visitorEmail: string,
  accessMode: string,
  customPermissions?: Record<string, CdzPermissions>,
  managerEmails?: string[]
): boolean {
  if (!accessMode || accessMode.trim().toUpperCase() === 'MANAGER') return false;
  const authorized = getAuthorizedTeamEmails(accessMode, customPermissions, managerEmails);
  if (authorized === null) return true;
  return authorized.map((e) => e.toLowerCase()).includes(visitorEmail.trim().toLowerCase());
}

/**
 * Filtre de sécurité universel : vérifie si un enregistrement appartient au périmètre autorisé
 * Fonctionne pour les CDZ, Superviseurs, Managers et utilisateurs personnalisés (fail-closed).
 */
export function isRecordAuthorizedForCdz(
  record: {
    chefZone?: string;
    superviseur?: string;
    emailCdz?: string;
    emailSup?: string;
    repr?: string;
    realisePar?: string;
    demandeur?: string;
    visiteurEmail?: string;
    visiteurNom?: string;
    codeClient?: string;
  },
  accessMode: string,
  customPermissions?: Record<string, CdzPermissions>,
  managerEmails?: string[]
): boolean {
  if (!accessMode || accessMode.trim().toUpperCase() === 'MANAGER') return false;
  const em = accessMode.trim().toLowerCase();

  // 1. Admin : visibilité totale à 360°
  if (ADMIN_EMAILS_SET.has(em)) return true;

  // 2. Vérifier si l'utilisateur a des permissions explicites (ou par défaut) avec accès 360°
  const userPerm = hasOwnPerm(customPermissions, em) || DEFAULT_CDZ_PERMISSIONS[em];
  if (userPerm?.isGlobalManager === true) {
    return true;
  }

  // 3. Si c'est un manager standard sans restriction explicite
  const effectiveManagers = (managerEmails || DEFAULT_MANAGERS.map((m) => m.email)).map((e) => e.toLowerCase());
  if (effectiveManagers.includes(em) && (!userPerm || userPerm.isGlobalManager !== false)) {
    return true;
  }

  // Fail-closed pour tout utilisateur inconnu
  const cdz = CDZ_LIST.find((c) => c.email.toLowerCase() === em);
  const supProfile = getSupervisorProfile(em);
  const isCollab = ALL_COLLABORATORS.some((c) => c.email.toLowerCase() === em);
  if (!userPerm && !DEFAULT_CDZ_PERMISSIONS[em] && !cdz && !supProfile && !isCollab) {
    return false;
  }

  // 4. Déterminer les emails d'équipe / collaborateurs autorisés
  const allowedEmails = userPerm?.allowedTeamEmails || DEFAULT_CDZ_PERMISSIONS[em]?.allowedTeamEmails;

  // 4.bis : Si c'est un Superviseur (SUP), restreindre strictement à ses propres enregistrements (PAS à tout le chefZone)
  if (supProfile && (!allowedEmails || allowedEmails.length === 0)) {
    const supVariants = [
      em,
      supProfile.nom,
      ...supProfile.nomVariants
    ];

    // Trouver les membres ou PRV associés à ce superviseur
    CDZ_LIST.forEach((c) => {
      c.members.forEach((m) => {
        if (m.email.toLowerCase() === em) {
          supVariants.push(m.nom);
          if (m.codePrv) supVariants.push(m.codePrv);
        }
      });
    });

    // 1. Frigos : rattachement direct par email du superviseur
    if (record.emailSup && record.emailSup.trim().toLowerCase() === em) return true;

    // 2. Visiteur email direct
    if (record.visiteurEmail && record.visiteurEmail.trim().toLowerCase() === em) return true;

    // 3. Périmètre sectoriel du superviseur (colonne superviseur, correspondance exacte/token)
    if (matchesIdentityStrict(record.superviseur, em, supVariants)) return true;

    // 4. Tâches réalisées par ce superviseur (colonne realisePar, correspondance exacte/token)
    if (matchesIdentityStrict(record.realisePar, em, supVariants)) return true;

    // 5. Tâches créées par le superviseur lui-même (colonne demandeur, correspondance exacte/token)
    if (matchesIdentityStrict(record.demandeur, em, supVariants)) return true;

    return false;
  }

  // 4.ter : Si c'est un Chef de Zone (CDZ), isoler à sa propre zone géographique
  if (cdz) {
    const cdzNames = [
      cdz.name.toLowerCase(),
      ...cdz.aliases.map((a) => a.toLowerCase())
    ];
    const cdzSups = cdz.supervisors.map((s) => s.toLowerCase());

    // 0. Frigos : email CDZ direct
    if (record.emailCdz && record.emailCdz.trim().toLowerCase() === em) return true;

    // 0b. Visiteur email direct
    if (record.visiteurEmail && record.visiteurEmail.trim().toLowerCase() === em) return true;

    // 1. Vérification par chefZone (Tâches & Frigos de sa zone)
    if (record.chefZone) {
      const cz = record.chefZone.trim().toLowerCase();
      if (cdzNames.some((n) => cz === n || cz.includes(n) || n.includes(cz))) return true;
      const match = getCdzForSupervisor(record.chefZone);
      if (match) {
        if (match.cdzEmail.toLowerCase() === em || cdzNames.some((n) => match.cdzName.toLowerCase() === n)) return true;
        // Affecté à un autre CDZ -> continuer les autres vérifications (ne pas retourner false ici)
      }
    }

    // 2. Vérification par superviseur rattaché à ce CDZ
    if (record.superviseur) {
      const sup = record.superviseur.trim().toLowerCase();
      if (cdzSups.some((s) => sup === s || sup.includes(s) || s.includes(sup))) return true;
      const match = getCdzForSupervisor(record.superviseur);
      if (match && (match.cdzEmail.toLowerCase() === em || cdzNames.some((n) => match.cdzName.toLowerCase() === n))) return true;
    }

    // 3. Tâches réalisées par un membre de la zone CDZ (colonne realisePar)
    if (record.realisePar) {
      const rp = record.realisePar.trim().toLowerCase();
      if (rp === em) return true;
      if (cdzNames.some((n) => rp.includes(n) || n.includes(rp))) return true;
      if (cdzSups.some((s) => rp.includes(s) || s.includes(rp))) return true;
      // Vérifier si realisePar est un email d'un membre de l'équipe CDZ
      if (cdz.teamEmails.some((te) => te.toLowerCase() === rp)) return true;
    }

    // 4. Tâches créées par le CDZ ou un de ses membres (colonne demandeur)
    if (record.demandeur) {
      const dem = record.demandeur.trim().toLowerCase();
      if (dem === em) return true;
      if (cdzNames.some((n) => dem.includes(n) || n.includes(dem))) return true;
    }

    return false;
  }

  if (!cdz && (!allowedEmails || allowedEmails.length === 0)) {
    // Nouvel utilisateur sans configuration d'équipe -> ne voit rien d'autre que lui-même
    if (record.emailCdz && record.emailCdz.toLowerCase() === em) return true;
    if (record.visiteurEmail && record.visiteurEmail.toLowerCase() === em) return true;
    if (record.realisePar && record.realisePar.toLowerCase() === em) return true;
    if (record.demandeur && record.demandeur.toLowerCase() === em) return true;
    return false;
  }

  const teamEmailsList = (allowedEmails && allowedEmails.length > 0) ? allowedEmails : (cdz ? cdz.teamEmails : [em]);
  const allowedSet = new Set(teamEmailsList.map((e) => e.toLowerCase()));

  // 0. Correspondance DIRECTE par adresse email CDZ ou Superviseur (@ CDZ / @ SUPERVISEUR)
  if (record.emailCdz) {
    const eCdz = record.emailCdz.trim().toLowerCase();
    if (eCdz === em || allowedSet.has(eCdz)) return true;
  }
  if (record.emailSup) {
    const eSup = record.emailSup.trim().toLowerCase();
    if (allowedSet.has(eSup)) return true;
  }

  // Construire la liste des noms et alias de collaborateurs autorisés
  const allowedNames: string[] = [];
  if (cdz) {
    allowedNames.push(cdz.name.toLowerCase());
    cdz.aliases.forEach((a) => allowedNames.push(a.toLowerCase()));
    cdz.supervisors.forEach((s) => allowedNames.push(s.toLowerCase()));
  }
  ALL_COLLABORATORS.forEach((collab) => {
    if (allowedSet.has(collab.email.toLowerCase())) {
      allowedNames.push(collab.nom.toLowerCase());
      const baseName = collab.nom.replace(/\s*\([^)]*\)/, '').trim().toLowerCase();
      if (baseName) allowedNames.push(baseName);
    }
  });

  // A. Vérification par chef de zone / colonne chef ou affectation superviseur
  if (record.chefZone) {
    const cz = record.chefZone.trim().toLowerCase();
    if (cz === em || allowedSet.has(cz)) return true;
    if (allowedNames.some((n) => cz.includes(n) || n.includes(cz))) return true;
    const match = getCdzForSupervisor(record.chefZone);
    if (match && (match.cdzEmail.toLowerCase() === em || allowedNames.some((n) => match.cdzName.toLowerCase().includes(n)))) return true;
  }

  // B. Vérification par superviseur
  if (record.superviseur) {
    const sup = record.superviseur.trim().toLowerCase();
    if (sup === em || allowedSet.has(sup)) return true;
    if (allowedNames.some((n) => sup.includes(n) || n.includes(sup))) return true;
    const match = getCdzForSupervisor(record.superviseur);
    if (match && (match.cdzEmail.toLowerCase() === em || allowedNames.some((n) => match.cdzName.toLowerCase().includes(n)))) return true;
  }

  // C. Vérification par email direct ou nom (visiteurEmail, realisePar, demandeur)
  if (record.visiteurEmail && (allowedSet.has(record.visiteurEmail.toLowerCase()) || allowedNames.some((n) => record.visiteurEmail!.toLowerCase().includes(n)))) return true;
  if (record.realisePar) {
    const rp = record.realisePar.trim().toLowerCase();
    if (allowedSet.has(rp) || allowedNames.some((n) => rp.includes(n) || n.includes(rp))) return true;
  }
  if (record.demandeur) {
    const dem = record.demandeur.trim().toLowerCase();
    if (allowedSet.has(dem) || allowedNames.some((n) => dem.includes(n) || n.includes(dem))) return true;
  }

  // D. Vérification par nom visiteur
  if (record.visiteurNom) {
    const vn = record.visiteurNom.trim().toLowerCase();
    if (allowedNames.some((n) => vn.includes(n) || n.includes(vn))) return true;
  }

  // E. Vérification par repr / commercial
  if (record.repr) {
    const rep = record.repr.trim().toLowerCase();
    if (allowedNames.some((n) => rep.includes(n) || n.includes(rep))) return true;
  }

  return false;
}

// =========================================================================
// TABLE DES SUPERVISEURS (profil individuel, pour accès rôle SUP)
// =========================================================================
export const SUPERVISOR_PROFILES: SupervisorProfile[] = [
  // Jouini Mohamed
  {
    email: 'ahmed.trabelsi@vilavi.tn',
    nom: 'AHMED TRABELSI',
    cdzEmail: 'mohamed.jouini@vilavi.tn',
    cdzName: 'JOUINI MOHAMED',
    nomVariants: ['AHMED TRABELSI', 'TRABELSI AHMED', 'AHMED TRABELSI_BIS']
  },
  {
    email: 'aymen.amdouni@vilavi.tn',
    nom: 'AMDOUNI AYMEN',
    cdzEmail: 'mohamed.jouini@vilavi.tn',
    cdzName: 'JOUINI MOHAMED',
    nomVariants: ['AMDOUNI AYMEN', 'AYMEN AMDOUNI', 'AMDOUNI AYMEN_BIS']
  },
  {
    email: 'seif.ayari@vilavi.tn',
    nom: 'SAIF AYARI',
    cdzEmail: 'mohamed.jouini@vilavi.tn',
    cdzName: 'JOUINI MOHAMED',
    nomVariants: ['SAIF AYARI', 'SEIF AYARI', 'AYARI SEIF', 'SAIF AYARI_BIS']
  },
  {
    email: 'issam.saidi@vilavi.tn',
    nom: 'ISSAM SAIDI',
    cdzEmail: 'mourad.hasnaoui@vilavi.tn',
    cdzName: 'MOURAD HASNAOUI',
    nomVariants: ['ISSAM SAIDI', 'SAIDI ISSAM', 'ISSAM SAIDI_BIS']
  },
  {
    email: 'chokri.zghidi@vilavi.tn',
    nom: 'ZGHIDI CHOKRI',
    cdzEmail: 'mourad.hasnaoui@vilavi.tn',
    cdzName: 'MOURAD HASNAOUI',
    nomVariants: ['ZGHIDI CHOKRI', 'CHOKRI ZGHIDI', 'ZGHIDI CHOKRI_BIS']
  },
  {
    email: 'sami.mezzi@vilavi.tn',
    nom: 'MEZZI SAMI',
    cdzEmail: 'mourad.hasnaoui@vilavi.tn',
    cdzName: 'MOURAD HASNAOUI',
    nomVariants: ['MEZZI SAMI', 'SAMI MEZZI', 'MEZZI SAMI_BIS']
  },
  // Soudani Fahmi
  {
    email: 'wajdi.kalaii@vilavi.tn',
    nom: 'WAJDI KALAII',
    cdzEmail: 'fahmi.soudani@vilavi.tn',
    cdzName: 'SOUDANI FAHMI',
    nomVariants: ['WAJDI KALAII', 'KALAII WAJDI']
  },
  // Boukottaya Tarek
  {
    email: 'wajih.arwa@vilavi.tn',
    nom: 'ARWA WAJIH',
    cdzEmail: 'tarak.boukottaya@vilavi.tn',
    cdzName: 'BOUKOTTAYA TAREK',
    nomVariants: ['ARWA WAJIH', 'WAJIH ARWA', 'ARWA WAJIH_BIS']
  },
  {
    email: 'omar.hrichi@vilavi.tn',
    nom: 'HRICHI OMAR',
    cdzEmail: 'tarak.boukottaya@vilavi.tn',
    cdzName: 'BOUKOTTAYA TAREK',
    nomVariants: ['HRICHI OMAR', 'OMAR HRICHI', 'HRICHI OMAR_BIS']
  },
  // Sami Ezzar
  {
    email: 'maher.ayeb@vilavi.tn',
    nom: 'MAHER AYEB',
    cdzEmail: 'sami.ez@vilavi.tn',
    cdzName: 'EZZAR SAMI',
    nomVariants: ['MAHER AYEB', 'AYEB MAHER']
  },
  {
    email: 'ahmed.amara@vilavi.tn',
    nom: 'AMARA MOHAMED AHMED',
    cdzEmail: 'sami.ez@vilavi.tn',
    cdzName: 'EZZAR SAMI',
    nomVariants: ['AMARA MOHAMED AHMED', 'AHMED AMARA', 'AMARA AHMED']
  },
  {
    email: 'hamza.miled@vilavi.tn',
    nom: 'MILED HAMZA',
    cdzEmail: 'sami.ez@vilavi.tn',
    cdzName: 'EZZAR SAMI',
    nomVariants: ['MILED HAMZA', 'HAMZA MILED']
  },
  // Debeghi Lotfi
  {
    email: 'mohamed.rebah@vilavi.tn',
    nom: 'REBAH MOHAMED',
    cdzEmail: 'debeghi.lotfi@vilavi.tn',
    cdzName: 'DABEGHI LOTFI',
    nomVariants: ['REBAH MOHAMED', 'MOHAMED REBAH']
  },
  {
    email: 'maher.benmansour@vilavi.tn',
    nom: 'BEN MANSOUR MAHER',
    cdzEmail: 'debeghi.lotfi@vilavi.tn',
    cdzName: 'DABEGHI LOTFI',
    nomVariants: ['BEN MANSOUR MAHER', 'MAHER BEN MANSOUR']
  },
  // Chouchene Abdelmajid
  {
    email: 'anis.kouki@vilavi.tn',
    nom: 'KOUKI ANIS',
    cdzEmail: 'abdelmajid.chouchene@vilavi.tn',
    cdzName: 'CHOUCHENE ABDELMAJID',
    nomVariants: ['KOUKI ANIS', 'ANIS KOUKI']
  }
];

/**
 * Retourne le profil superviseur si l'email est celui d'un SUP (et non d'un CDZ ou Manager)
 */
export function getSupervisorProfile(email: string): SupervisorProfile | null {
  if (!email) return null;
  const em = email.trim().toLowerCase();
  // Ne pas matcher les CDZs ni les managers
  if (CDZ_LIST.some((c) => c.email.toLowerCase() === em)) return null;
  return SUPERVISOR_PROFILES.find((s) => s.email.toLowerCase() === em) || null;
}
