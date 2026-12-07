/** The subset of Keycloak's UserRepresentation identity actually reads. */
export interface KeycloakUser {
  id: string;
  username: string;
  email?: string;
  emailVerified?: boolean;
  firstName?: string;
  lastName?: string;
  attributes?: Record<string, string[]>;
}

/** The subset of Keycloak's GroupRepresentation identity actually reads. */
export interface KeycloakGroup {
  id: string;
  name: string;
  path: string;
}

/** The subset of Keycloak's UserSessionRepresentation the security overview shows. */
export interface KeycloakSession {
  id: string;
  ipAddress: string;
  /** Epoch milliseconds. */
  start: number;
  lastAccess: number;
  /** clientId to display name. */
  clients: Record<string, string>;
}

/** The subset of Keycloak's CredentialRepresentation identity reads: only the type matters. */
export interface KeycloakCredential {
  id: string;
  type: string;
}
