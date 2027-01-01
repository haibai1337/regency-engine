// Patch releases can share a presentation contract. Only hdCompatibility
// participates in the HD.pack header and asset-index digest.
export const engineVersion = '0.9-b3.4';
export const hdCompatibility = '0.9-b3';
// Key each published HD version by the combined index (database + supplements).
// Preserve previous entries when the selection changes.
export const hdVersions = Object.freeze({
  '9bb17bdd77c2c20b8290adc6711d0c139d74a05c74a9373f9451792bfc6df5b9': '0.9-b3.1',
});
export const buildNumber = 4;
// Beta and RC builds follow prereleases until the player chooses a channel.
export const defaultUpdateChannel = version => version.includes('-') ? 'preview' : 'stable';
