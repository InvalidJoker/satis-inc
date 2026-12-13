/** Shared enums used by both the database schema and the client. */
export const FACTORY_STATUSES = ['planned', 'building', 'online', 'offline'] as const;
export type FactoryStatus = (typeof FACTORY_STATUSES)[number];

export const TRANSPORTS = ['belt', 'pipe', 'train', 'truck', 'drone'] as const;
export type Transport = (typeof TRANSPORTS)[number];

export const FUELS = ['uranium', 'plutonium', 'ficsonium'] as const;
export type Fuel = (typeof FUELS)[number];

/** Where uranium waste goes: plutonium reactors, plutonium rods into the AWESOME Sink, or storage. */
export const URANIUM_WASTE = ['plutonium', 'sink', 'store'] as const;
export type UraniumWaste = (typeof URANIUM_WASTE)[number];

/** Where plutonium waste goes: ficsonium reactors or storage (it can't be sunk). */
export const PLUTONIUM_WASTE = ['ficsonium', 'store'] as const;
export type PlutoniumWaste = (typeof PLUTONIUM_WASTE)[number];

/** Drone fuels (satisfactory.wiki.gg/wiki/Drone). */
export const DRONE_FUELS = [
	'battery',
	'fuel',
	'turbofuel',
	'rocket',
	'ionized',
	'uranium',
	'plutonium'
] as const;
export type DroneFuel = (typeof DRONE_FUELS)[number];

/** What a station or drone port does for the factory it serves. Trains do one; drones may do both. */
export const PORT_FLOWS = ['in', 'out', 'both'] as const;
export type PortFlow = (typeof PORT_FLOWS)[number];
export const TRAIN_FLOWS = ['in', 'out'] as const;
export const FLOW_LABEL: Record<PortFlow, string> = {
	in: 'Delivers to it',
	out: 'Picks up from it',
	both: 'Delivers to and picks up from it'
};

/** Non-nuclear power plant kinds. */
export const POWER_KINDS = ['fuel', 'coal', 'biomass'] as const;
export type PowerKind = (typeof POWER_KINDS)[number];

/** Things that appear on the graph and the map. */
export const ENTITY_KINDS = ['factory', 'power', 'nuclear'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];
