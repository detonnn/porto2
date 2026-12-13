const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const RECENT_DAYS = 3;
const MAX_COMMITS = 100;

const QUERY = `
  query($login: String!, $since: GitTimestamp!) {
    user(login: $login) {
      contributionsCollection {
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
      repositories(first: 10, orderBy: { field: PUSHED_AT, direction: DESC }, privacy: PUBLIC, isFork: false, ownerAffiliations: [OWNER, COLLABORATOR]) {
        nodes {
          name
          url
          pushedAt
          defaultBranchRef {
            target {
              ... on Commit {
                oid
                messageHeadline
                committedDate
                url
              }
            }
          }
          refs(refPrefix: "refs/heads/", first: 10) {
            nodes {
              target {
                ... on Commit {
                  history(first: 30, since: $since) {
                    nodes {
                      oid
                      messageHeadline
                      committedDate
                      url
                      author { user { login } }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return res.status(503).json({
      error: 'GITHUB_TOKEN belum dikonfigurasi di environment variables.',
    });
  }

  const rawUser = (req.query?.username || 'detonnn').toString().trim();
  if (!/^[a-zA-Z0-9-]+$/.test(rawUser)) {
    return res.status(400).json({ error: 'Username GitHub tidak valid.' });
  }

  try {
    const ghRes = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'voyager-portfolio',
      },
      body: JSON.stringify({
        query: QUERY,
        variables: {
          login: rawUser,
          since: new Date(Date.now() - RECENT_DAYS * 86400000).toISOString(),
        },
      }),
    });

    if (!ghRes.ok) {
      return res.status(502).json({ error: `GitHub API error (${ghRes.status})` });
    }

    const payload = await ghRes.json();
    if (payload.errors?.length) {
      return res.status(502).json({ error: payload.errors[0].message || 'GitHub GraphQL error' });
    }

    const calendar = payload.data?.user?.contributionsCollection?.contributionCalendar;
    if (!calendar) {
      return res.status(404).json({ error: 'User GitHub tidak ditemukan.' });
    }

    const contributions = [];
    for (const week of calendar.weeks || []) {
      for (const day of week.contributionDays || []) {
        contributions.push({
          date: day.date,
          count: day.contributionCount,
          level: LEVEL_MAP[day.contributionLevel] ?? 0,
        });
      }
    }

    const repos = payload.data?.user?.repositories?.nodes || [];
    const login = rawUser.toLowerCase();
    const toCommit = (repo, c) => ({
      repo: repo.name,
      sha: c.oid.slice(0, 7),
      message: c.messageHeadline,
      url: c.url,
      date: c.committedDate,
    });

    const seen = new Set();
    const recent = [];
    for (const repo of repos) {
      for (const ref of repo.refs?.nodes || []) {
        const history = ref.target?.history?.nodes || [];
        for (const c of history) {
          if (seen.has(c.oid)) continue;
          const author = c.author?.user?.login;
          if (!author || author.toLowerCase() !== login) continue;
          seen.add(c.oid);
          recent.push(toCommit(repo, c));
        }
      }
    }
    recent.sort((a, b) => new Date(b.date) - new Date(a.date));

    const head = repos[0]?.defaultBranchRef?.target;
    const latest = recent[0] || (head?.oid ? toCommit(repos[0], head) : null);

    return res.status(200).json({
      total: { lastYear: calendar.totalContributions },
      contributions,
      recentCommits: recent.slice(0, MAX_COMMITS),
      recentDays: RECENT_DAYS,
      latest,
    });
  } catch (err) {
    console.error('contributions api error:', err);
    return res.status(500).json({ error: 'Gagal mengambil data kontribusi GitHub' });
  }
}
