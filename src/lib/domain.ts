/** Shared enums used by both the database schema and the client. */
export const FACTORY_STATUSES = ['planned', 'building', 'online', 'offline'] as const;
export type FactoryStatus = (typeof FACTORY_STATUSES)[number];

export const TRANSPORTS = ['belt', 'pipe', 'train', 'truck', 'drone'] as const;
export type Transport = (typeof TRANSPORTS)[number];

export const FUELS = ['uranium', 'plutonium', 'ficsonium'] as const;
export type Fuel = (typeof FUELS)[number];

/** Non-nuclear power plant kinds. */
export const POWER_KINDS = ['fuel', 'coal', 'biomass'] as const;
export type PowerKind = (typeof POWER_KINDS)[number];

/** Things that appear on the graph and the map. */
export const ENTITY_KINDS = ['factory', 'power', 'nuclear'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];
