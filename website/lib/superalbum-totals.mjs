export function summarizeSuperalbums(parents, reels, covers = []) {
  const byId = new Map(reels.map(reel => [reel.shortcode, reel]));
  const owners = new Map(covers.map(cover => [cover.shortcode, cover.username]));
  return parents.map(parent => {
    const members = [...new Set(parent.members)];
    const profiles = new Set();
    const row = { name: parent.name, reels: members.length, likes: 0, comments: 0, views: 0 };
    for (const id of members) {
      const reel = byId.get(id);
      const username = reel?.username || owners.get(id);
      if (username) profiles.add(username);
      for (const field of ['likes', 'comments', 'views']) {
        if (Number.isFinite(reel?.[field]?.value)) row[field] += reel[field].value;
      }
    }
    row.profiles = profiles.size;
    for (const field of ['likes', 'comments', 'views']) row[`average_${field}`] = profiles.size ? row[field] / profiles.size : null;
    return row;
  }).sort((a, b) => b.reels - a.reels || a.name.localeCompare(b.name));
}
