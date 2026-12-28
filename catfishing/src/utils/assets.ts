/** Every runtime asset goes through here so the game works from any base path. */
export const asset = (path: string) => `${import.meta.env.BASE_URL}assets/${path}`;
