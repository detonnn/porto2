const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const QUERY = `
  query($login: String!) {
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
        variables: { login: rawUser },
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

    return res.status(200).json({
      total: { lastYear: calendar.totalContributions },
      contributions,
    });
  } catch (err) {
    console.error('contributions api error:', err);
    return res.status(500).json({ error: 'Gagal mengambil data kontribusi GitHub' });
  }
}
