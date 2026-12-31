// Patch releases can share a presentation contract. Only hdCompatibility
// participates in the HD.pack header and asset-index digest.
export const engineVersion = '0.9-b3.1';
export const hdCompatibility = '0.9-b3';
export const buildNumber = 1;
// Beta and RC builds follow prereleases until the player chooses a channel.
export const defaultUpdateChannel = version => version.includes('-') ? 'preview' : 'stable';
