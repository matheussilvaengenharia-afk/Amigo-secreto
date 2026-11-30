export interface EventInfo {
  title: string;
  budget: string;
  exchangeDate: string;
  notes: string;
}

export interface PublicParticipant {
  id: string;
  name: string;
  revealedAt: string | null;
  createdAt: string;
}

export interface AdminParticipant extends PublicParticipant {
  accessCode: string | null;
  inviteToken: string | null;
}

export interface PublicStatusResponse {
  event: EventInfo;
  participantCount: number;
  revealedCount: number;
  drawReady: boolean;
  drawGeneratedAt: string | null;
}

export interface AdminAuthStatusResponse {
  configured: boolean;
  usingEnvPasscode: boolean;
}

export interface AdminStateResponse {
  event: EventInfo;
  participants: AdminParticipant[];
  drawReady: boolean;
  drawGeneratedAt: string | null;
  revealedCount: number;
}

export interface LookupResponse {
  participant: {
    id: string;
    name: string;
    alreadyRevealed: boolean;
  };
  event: EventInfo;
}

export interface RevealResponse {
  giverName: string;
  receiverName: string;
  revealedAt: string;
  event: EventInfo;
}
