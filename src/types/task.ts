export interface TaskItem {
  id: string;
  code: string;
  titre: string;
  desc: string;
  echeance: string; // yyyy-MM-dd
  statut: string;
  demandeur: string;
  dateReal: string;
  realisePar: string;
  dateCreation: string;
  trouve: boolean;
  // Données enrichies client
  chef: string; // Nom Chef de Zone
  superviseur?: string; // Nom du Superviseur assigné
  cdr: string; // Délégation / CDR
  repr: string; // Nom Représentant
  clientNom: string; // Raison sociale
  ca25: number; // CA TTC 2025
  ca26: number; // CA TTC 2026
  dateInsc: string;
  inscrit: boolean;
  lat: number;
  lng: number;
  clientStatut: string;
  habillage: string;
  // Calculés côté dashboard
  done?: boolean;
  late?: boolean;
  etat?: 'Terminée' | 'En attente' | 'En retard';
  ecart?: number | null;
}

export interface CdzBudget {
  cdzEmail: string;
  nom: string;
  aliases: string[];
  zone: string;
  budgetHabillageHt: number;
  budgetCadeauTtc: number;
}

export interface RealisationRow {
  code: string;
  mois: number;
  pref: string;
  ht: number;
}

export interface RealisationData {
  rows: [string, number, string, number][]; // [code, mois, pref, ht]
  noms: Record<string, string>;
  maj: string;
  stats?: {
    lues: number;
    annee: number;
    site: number;
    cat: number;
    crit: { annee: number; site: string; cat: string };
  };
}

export interface FrigoItem {
  serial: string;
  codeClient: string;
  nomClient: string;
  habillage: string;
  usage: string;
  statutFrz: string;
  annee: string;
  map: string;
  nbFrz: string | number;
  datePremFact: string;
  dateDerFact: string;
  nbScan: string | number;
  dateDernScan: string;
  confFrzGps: string;
  gpsVisit: string;
  confClt: string;
  contrat: string;
  date: string;
  statut: string;
  classe: string;
  codeRep: string;
  nomRep: string;
  superviseur: string;
  chefZone: string;
  emailCdz?: string;
  emailSup?: string;
  score: string | number;
  risque: string;
  actions: string;
  impactScan?: string;
  impactActivation?: string;
  impactRythmeVente?: string;
  impactStatut?: string;
  impactDetection?: string;
  impactGps?: string;
  impactContrat?: string;
  lat?: number;
  lng?: number;
}

export interface FrigoData {
  frigos: FrigoItem[];
  maj: string;
  champsAbsents?: string[];
  formulesEnErreur?: string[];
  note?: string;
  noteCarte?: string;
}

export interface BaseClientItem {
  code: string;
  nom: string;
  chef: string;
  superviseur?: string;
  cdr: string;
  repr: string;
  codeRep?: string;
  activite: string;
  classe: string;
  statut: string;
  ca25: number;
  ca26: number;
  nbrFrz: number;
  routing: string;
  dateDernFact?: string;
  lat: number;
  lng: number;
  gsm?: string;
}

export interface VisiteItem {
  id: string;
  date: string; // YYYY-MM-DD
  codeClient: string;
  clientNom?: string;
  activite?: string;
  gsm?: string;
  positionRaw: string;
  statutGps: 'Sur site' | 'Hors zone' | 'Non spécifié';
  hasCoords: boolean;
  lat?: number;
  lng?: number;
  visiteurEmail: string;
  visiteurNom: string;
  cdzEmail?: string;
  cdzNom?: string;
  role?: 'CDZ' | 'SUP' | 'PRV' | 'Direction' | 'Autre';
}

export interface VisiteClientRow {
  code: string;
  nom: string;
  chef: string;
  superviseur: string;
  cdr: string;
  repr: string;
  activite: string;
  classe: string;
  statutClient: string;
  ca25: number;
  ca26: number;
  nbrFrz: number;
  routing: string;
  dateDernFact: string;
  clientLat: number;
  clientLng: number;
  inBaseClient: boolean;
  nbVisites: number;
  nbSurSite: number;
  nbHorsZone: number;
  nbSansGps: number;
  tauxConformite: number | null;
  statutConformite: 'Conforme (Sur site)' | 'Partiellement conforme' | 'Non conforme (Hors zone)' | 'Non visité';
  premiereVisite: string;
  derniereVisite: string;
  visiteursSummary: Array<{
    email: string;
    nom: string;
    total: number;
    surSite: number;
    horsZone: number;
  }>;
  visites: VisiteItem[];
}

export interface VisiteData {
  visites: VisiteItem[];
  clients: BaseClientItem[];
  maj: string;
  totalVisites?: number;
  totalClients?: number;
}

export interface AuthUser {
  email: string;
  nom: string;
  role: string;
  isAdmin: boolean;
  isGlobalManager: boolean;
  canAccessVisites: boolean;
  canAccessInventaire?: boolean;
  allowedModules: ('pOverview' | 'pFrigos' | 'pVisites' | 'pInventaire')[];
  mustChangePassword?: boolean;
  authMethod?: 'google' | 'password';
}

export interface FrigoMouvement {
  date: string;
  heure?: string;
  serial: string;
  codeClient: string;
  nomClient: string;
}

export interface FrigoInventaireDiagExterne {
  vitre: string;
  cles: string;
  roues: string;
  carrosserie: string;
  poignees: string;
  cacheMoteur: string;
  afficheur: string;
  led: string;
}

export interface FrigoInventaireDiagInterne {
  compresseur: string;
  bouchage: string;
  transformateur: string;
  cable: string;
  fuite: string;
  thermostat: string;
  panneElec: string;
}

export type StatutFrigoInventaire = 'Neuf' | 'Disponible' | 'À réparer' | 'Irréparable' | 'Ferraille';

export interface PieceRechangeDispo {
  key: string;
  label: string;
  etat: 'Neuf' | 'En bon état';
}

export interface FrigoInventaireItem {
  id: string;
  date: string;
  heure?: string;
  utilisateur: string;
  depot: string;
  serial: string;
  habillage: string;
  image: string;
  statut: string;
  statutFrigo?: StatutFrigoInventaire;
  critiqueOk?: boolean;
  piecesRechange?: PieceRechangeDispo[];
  diagExterne: FrigoInventaireDiagExterne;
  diagInterne: FrigoInventaireDiagInterne;
  nbPlanifier: number;
  nbUrgent: number;
  nbNonReparable: number;
  nbBonEtat: number;
  nbNeuf?: number;
  etatGlobal: 'Bon état' | 'À planifier' | 'Urgent' | 'Non réparable';
}

export interface InventaireData {
  items: FrigoInventaireItem[];
  maj: string;
  total?: number;
  source?: string;
}

export interface FrigoFilters {
  zSerial: string;
  zStatuts: string[];
  zAnnees: string[];
  zContrats: string[];
  zReps: string[];
  zSups: string[];
  zChefs: string[];
  zRisques: string[];
  zActions: string[];
}

