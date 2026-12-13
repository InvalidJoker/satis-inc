/** Shared enums used by both the database schema and the client. */
export const FACTORY_STATUSES = ['planned', 'building', 'online', 'offline'] as const;
export type FactoryStatus = (typeof FACTORY_STATUSES)[number];

export const TRANSPORTS = ['belt', 'pipe', 'train', 'truck', 'drone'] as const;
export type Transport = (typeof TRANSPORTS)[number];

export const FUELS = ['uranium', 'plutonium', 'ficsonium'] as const;
export type Fuel = (typeof FUELS)[number];
