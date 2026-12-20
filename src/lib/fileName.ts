/** A file name from a trip title: no characters a file system refuses. */
export const fileName = (title: string, ext: string) => `${title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'trip'}.${ext}`;
