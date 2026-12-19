import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { json } from './incremental.mjs';

export async function linkedVercelProject(site) {
  site = resolve(site);
  for (let base = site; ; base = dirname(base)) {
    const direct = await json(join(base, '.vercel', 'project.json'));
    if (direct.projectId && direct.orgId) return { ...direct, projectRoot: base };
    const repo = await json(join(base, '.vercel', 'repo.json'));
    const candidates = (repo.projects || []).filter(project => {
      if (!project.id || !project.orgId || typeof project.directory !== 'string') return false;
      const path = relative(resolve(base, project.directory), site);
      return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep);
    }).sort((a, b) => resolve(base, b.directory).length - resolve(base, a.directory).length);
    if (candidates.length) {
      if (candidates[1] && resolve(base, candidates[0].directory) === resolve(base, candidates[1].directory)) {
        throw new Error('Multiple Vercel projects match this directory. Link the website folder to the intended project explicitly.');
      }
      const project = candidates[0];
      return { projectId: project.id, orgId: project.orgId, projectName: project.name, projectRoot: resolve(base, project.directory) };
    }
    if (dirname(base) === base) return null;
  }
}
