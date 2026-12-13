/** Entity shown in the shared inspector panel; any page can open it. */
export const inspector = $state<{ id: string | null }>({ id: null });

export function inspect(id: string | null) {
	inspector.id = id;
}
