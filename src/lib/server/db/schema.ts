import {
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	type AnySQLiteColumn
} from 'drizzle-orm/sqlite-core';
import {
	DRONE_FUELS,
	FACTORY_STATUSES,
	PLUTONIUM_WASTE,
	PORT_FLOWS,
	TRAIN_FLOWS,
	POWER_KINDS,
	TRANSPORTS,
	URANIUM_WASTE
} from '../../domain';

const id = () =>
	text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
	integer('created_at', { mode: 'timestamp' })
		.notNull()
		.$defaultFn(() => new Date());

export const factory = sqliteTable('factory', {
	id: id(),
	name: text('name').notNull(),
	status: text('status', { enum: FACTORY_STATUSES }).notNull().default('planned'),
	location: text('location').notNull().default(''),
	notes: text('notes').notNull().default(''),
	powerMw: real('power_mw').notNull().default(0),
	posX: real('pos_x').notNull().default(0),
	posY: real('pos_y').notNull().default(0),
	/** World position on the map (Unreal units); null when not placed. */
	mapX: real('map_x'),
	mapY: real('map_y'),
	/** JSON [[x, y], ...] outline on the map (Unreal units); null when not drawn. */
	footprint: text('footprint'),
	createdAt: createdAt()
});

export const factoryLink = sqliteTable('factory_link', {
	id: id(),
	factoryId: text('factory_id')
		.notNull()
		.references(() => factory.id, { onDelete: 'cascade' }),
	label: text('label').notNull().default(''),
	url: text('url').notNull()
});

export const factoryItem = sqliteTable('factory_item', {
	id: id(),
	factoryId: text('factory_id')
		.notNull()
		.references(() => factory.id, { onDelete: 'cascade' }),
	direction: text('direction', { enum: ['in', 'out'] }).notNull(),
	item: text('item').notNull(),
	rate: real('rate').notNull()
});

/** Supply line between any two entities (factory or plant); ids are UUIDs across tables. */
export const connection = sqliteTable('connection', {
	id: id(),
	sourceId: text('source_id').notNull(),
	targetId: text('target_id').notNull(),
	item: text('item').notNull(),
	rate: real('rate').notNull(),
	transport: text('transport', { enum: TRANSPORTS }).notNull().default('belt'),
	/** Train line carrying it, for train transport. */
	lineId: text('line_id').references(() => trainLine.id, { onDelete: 'set null' }),
	/** Home port of the drone carrying it, for drone transport. */
	droneId: text('drone_id').references((): AnySQLiteColumn => dronePort.id, {
		onDelete: 'set null'
	})
});

export const nuclearPlant = sqliteTable('nuclear_plant', {
	id: id(),
	name: text('name').notNull(),
	/** Uranium reactors; plutonium and ficsonium reactors follow from the waste. */
	reactors: integer('reactors').notNull().default(0),
	clock: real('clock').notNull().default(100),
	uraniumWaste: text('uranium_waste', { enum: URANIUM_WASTE }).notNull().default('plutonium'),
	plutoniumWaste: text('plutonium_waste', { enum: PLUTONIUM_WASTE }).notNull().default('ficsonium'),
	containers: integer('containers').notNull().default(0),
	containerCapacity: integer('container_capacity').notNull().default(24000),
	location: text('location').notNull().default(''),
	notes: text('notes').notNull().default(''),
	/** JSON PlantSettings: recipes, somersloops, emergency and buffers. */
	settings: text('settings').notNull().default('{}'),
	/** Graph position; null until placed. */
	posX: real('pos_x'),
	posY: real('pos_y'),
	/** World position on the map (Unreal units); null when not placed. */
	mapX: real('map_x'),
	mapY: real('map_y'),
	/** JSON [[x, y], ...] outline on the map (Unreal units); null when not drawn. */
	footprint: text('footprint'),
	createdAt: createdAt()
});

/** Fuel, coal and biomass power plants. */
export const powerPlant = sqliteTable('power_plant', {
	id: id(),
	name: text('name').notNull(),
	kind: text('kind', { enum: POWER_KINDS }).notNull(),
	/** Fuel item class, e.g. Desc_LiquidTurboFuel_C */
	fuel: text('fuel').notNull(),
	generators: integer('generators').notNull().default(1),
	clock: real('clock').notNull().default(100),
	location: text('location').notNull().default(''),
	notes: text('notes').notNull().default(''),
	/** JSON ChainSettings for fuel plants: recipes, somersloops, miners. */
	settings: text('settings').notNull().default('{}'),
	/** Graph position; null until placed. */
	posX: real('pos_x'),
	posY: real('pos_y'),
	/** World position on the map (Unreal units); null when not placed. */
	mapX: real('map_x'),
	mapY: real('map_y'),
	/** JSON [[x, y], ...] outline on the map (Unreal units); null when not drawn. */
	footprint: text('footprint'),
	createdAt: createdAt()
});

/** A planned or built extractor on a resource node from the static node dataset. */
export const nodeClaim = sqliteTable('node_claim', {
	id: id(),
	nodeId: text('node_id').notNull(),
	extractor: text('extractor').notNull(),
	clock: real('clock').notNull().default(100),
	status: text('status', { enum: FACTORY_STATUSES }).notNull().default('planned'),
	note: text('note').notNull().default(''),
	createdAt: createdAt()
});

/** Entities (factory or plant) fed by a node claim; one extractor can feed several. */
export const claimFactory = sqliteTable(
	'claim_factory',
	{
		claimId: text('claim_id')
			.notNull()
			.references(() => nodeClaim.id, { onDelete: 'cascade' }),
		factoryId: text('factory_id').notNull()
	},
	(t) => [primaryKey({ columns: [t.claimId, t.factoryId] })]
);

/** A drone port with its one drone, flying to one destination port. */
export const dronePort = sqliteTable('drone_port', {
	id: id(),
	name: text('name').notNull(),
	/** Map position, Unreal units. */
	x: real('x').notNull(),
	y: real('y').notNull(),
	/** Factory or plant it serves (any entity id, no foreign key). */
	entityId: text('entity_id'),
	flow: text('flow', { enum: PORT_FLOWS }).notNull().default('both'),
	targetId: text('target_id').references((): AnySQLiteColumn => dronePort.id, {
		onDelete: 'set null'
	}),
	fuel: text('fuel', { enum: DRONE_FUELS }).notNull().default('battery'),
	notes: text('notes').notNull().default(''),
	createdAt: createdAt()
});

export const trainStation = sqliteTable('train_station', {
	id: id(),
	name: text('name').notNull(),
	x: real('x').notNull(),
	y: real('y').notNull(),
	factoryId: text('factory_id').references(() => factory.id, { onDelete: 'set null' }),
	flow: text('flow', { enum: TRAIN_FLOWS }).notNull().default('in'),
	notes: text('notes').notNull().default(''),
	createdAt: createdAt()
});

export const trainLine = sqliteTable('train_line', {
	id: id(),
	name: text('name').notNull(),
	color: text('color').notNull().default('#f99d3b'),
	trains: integer('trains').notNull().default(1),
	/** Cars per train. */
	freightCars: integer('freight_cars').notNull().default(1),
	fluidCars: integer('fluid_cars').notNull().default(0),
	/** Measured round trip in minutes; estimated from the map when null. */
	tripMinutes: real('trip_minutes'),
	notes: text('notes').notNull().default(''),
	createdAt: createdAt()
});

export const trainStop = sqliteTable('train_stop', {
	id: id(),
	lineId: text('line_id')
		.notNull()
		.references(() => trainLine.id, { onDelete: 'cascade' }),
	stationId: text('station_id')
		.notNull()
		.references(() => trainStation.id, { onDelete: 'cascade' }),
	position: integer('position').notNull().default(0)
});

/** Items a train loads or unloads at a stop, per minute. Direction comes from the station. */
export const trainCargo = sqliteTable('train_cargo', {
	id: id(),
	stopId: text('stop_id')
		.notNull()
		.references(() => trainStop.id, { onDelete: 'cascade' }),
	/** Item name, as in factory inputs and outputs. */
	item: text('item').notNull(),
	rate: real('rate').notNull()
});

/** A drawn stretch of railway: JSON [[x, y], ...] in Unreal units. */
export const railTrack = sqliteTable('rail_track', {
	id: id(),
	points: text('points').notNull(),
	createdAt: createdAt()
});

/** Key/value app settings. */
export const appSetting = sqliteTable('app_setting', {
	key: text('key').primaryKey(),
	value: text('value').notNull()
});

export type Factory = typeof factory.$inferSelect;
export type FactoryLink = typeof factoryLink.$inferSelect;
export type FactoryItem = typeof factoryItem.$inferSelect;
export type Connection = typeof connection.$inferSelect;
export type NuclearPlant = typeof nuclearPlant.$inferSelect;
export type PowerPlant = typeof powerPlant.$inferSelect;
export type NodeClaim = typeof nodeClaim.$inferSelect;
export type TrainStation = typeof trainStation.$inferSelect;
export type TrainLine = typeof trainLine.$inferSelect;
export type TrainStop = typeof trainStop.$inferSelect;

/** Alternate recipes unlocked in the game; build plans may use these. */
export const unlockedRecipe = sqliteTable('unlocked_recipe', {
	recipeId: text('recipe_id').primaryKey()
});
