import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { FACTORY_STATUSES, FUELS, TRANSPORTS } from '../../domain';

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

export const connection = sqliteTable('connection', {
	id: id(),
	sourceId: text('source_id')
		.notNull()
		.references(() => factory.id, { onDelete: 'cascade' }),
	targetId: text('target_id')
		.notNull()
		.references(() => factory.id, { onDelete: 'cascade' }),
	item: text('item').notNull(),
	rate: real('rate').notNull(),
	transport: text('transport', { enum: TRANSPORTS }).notNull().default('belt')
});

export const nuclearPlant = sqliteTable('nuclear_plant', {
	id: id(),
	name: text('name').notNull(),
	fuel: text('fuel', { enum: FUELS }).notNull().default('uranium'),
	reactors: integer('reactors').notNull().default(1),
	clock: real('clock').notNull().default(100),
	fuelRecipe: text('fuel_recipe').notNull().default('standard'),
	/** Plant of the next fuel tier that receives this plant's leftover waste. */
	wasteTargetId: text('waste_target_id'),
	containers: integer('containers').notNull().default(0),
	containerCapacity: integer('container_capacity').notNull().default(24000),
	location: text('location').notNull().default(''),
	notes: text('notes').notNull().default(''),
	createdAt: createdAt()
});

export const wasteReservation = sqliteTable('waste_reservation', {
	id: id(),
	plantId: text('plant_id')
		.notNull()
		.references(() => nuclearPlant.id, { onDelete: 'cascade' }),
	label: text('label').notNull(),
	rate: real('rate').notNull()
});

export type Factory = typeof factory.$inferSelect;
export type FactoryLink = typeof factoryLink.$inferSelect;
export type FactoryItem = typeof factoryItem.$inferSelect;
export type Connection = typeof connection.$inferSelect;
export type NuclearPlant = typeof nuclearPlant.$inferSelect;
export type WasteReservation = typeof wasteReservation.$inferSelect;
