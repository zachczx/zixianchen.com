import dayjs from 'dayjs';

export type JobAvatarTone = 'blue' | 'teal' | 'ochre' | 'plum' | 'sage' | 'terracotta';

export interface Job {
	/** Official title, shown in the reading-pane Role line and accessibility labels. */
	title: string;
	/** Concise noun-phrase headline used as the email Subject line and inbox preview. */
	subject: string;
	/** Directorate, division, or domain, shown as the top line in the inbox list. */
	sender: string;
	/** Role or rank line shown beneath the directorate in the inbox list. */
	role: string;
	/** Agency short name used in the GAL sender name and email signature. */
	agency: 'MINDEF' | 'PMO';
	/** Work email address shown in the reading pane From line. */
	email: string;
	/** Two-letter monogram inside the circular contact avatar. */
	monogram: string;
	/** Muted Outlook-style contact tint for the avatar circle. */
	tone: JobAvatarTone;
	/** Short summary of the role. */
	desc: string;
	startDate: string; // ISO date: 'YYYY-MM-DD'
	endDate: string | null; // Inclusive ISO date: 'YYYY-MM-DD' or null for Present
	/** Key work bullets shown in the reading pane and mobile expansion. */
	details: string[];
}

export const jobs: Job[] = [
	{
		title: 'Deputy Director, Service Delivery Digitalization',
		subject: 'Service delivery digitalization, apps, and AI work',
		sender: 'Service Delivery Digitalization',
		role: 'Deputy Director',
		agency: 'MINDEF',
		email: 'chen_zixian@mindef.gov.sg',
		monogram: 'SD',
		tone: 'blue',
		desc: "Build, run stuff for citizens + employees services. Also dismantle what doesn't work.",
		startDate: '2023-12-01',
		endDate: null,
		details: [
			'Build and run digital services for citizens and employees, including managing apps and AI work.',
			"Dismantle legacy systems and processes that don't work anymore.",
		],
	},
	{
		title: 'Deputy Director, Policy & Governance Directorate',
		subject: 'Cloud and workplace digital experience policies',
		sender: 'Policy & Governance Directorate',
		role: 'Deputy Director',
		agency: 'PMO',
		email: 'chen_zixian@pmo.gov.sg',
		monogram: 'PG',
		tone: 'teal',
		desc: 'Policies & funding for Govt cloud, on-prem hosting, SG Tech Stack, endpoint devices, dev toolchains.',
		startDate: '2021-11-01',
		endDate: '2023-11-30',
		details: [
			'Led a team of five on government tech policy, funding, and infrastructure design.',
			'Covered Government cloud, on-prem hosting, SG Tech Stack, endpoint devices, and developer toolchains.',
			'Wrote recommendations, guides, and tenders for hybrid work across the public service.',
		],
	},
	{
		title: 'Assistant Director, Communications Technology',
		subject: 'Social media analytics system, R&D investments',
		sender: 'Communications Technology',
		role: 'Assistant Director',
		agency: 'MINDEF',
		email: 'chen_zixian@mindef.gov.sg',
		monogram: 'CT',
		tone: 'ochre',
		desc: 'Developed & bought media analytic products. Led investments in NLP & CV research.',
		startDate: '2018-11-01',
		endDate: '2021-10-31',
		details: [
			'Built and bought media analytics products, working alongside project leads, engineers, and analysts.',
			'Funded and managed NLP and computer vision R&D with industry and research institutes.',
		],
	},
	{
		title: 'Communications Strategist',
		subject: 'Communications campaigns and strategy',
		sender: 'Communications Strategy',
		role: 'Communications Strategist',
		agency: 'MINDEF',
		email: 'chen_zixian@mindef.gov.sg',
		monogram: 'CS',
		tone: 'plum',
		desc: 'Developed comms campaigns and strategies.',
		startDate: '2017-11-01',
		endDate: '2018-10-31',
		details: [
			'Planned public communications campaigns and strategies.',
			'Researched communications approaches and tested off-the-shelf tools to see what actually worked.',
		],
	},
	{
		title: 'Media Relations Officer',
		subject: 'Media ops, campaigns, speeches, and crisis comms',
		sender: 'Media Relations',
		role: 'Media Relations Officer',
		agency: 'MINDEF',
		email: 'chen_zixian@mindef.gov.sg',
		monogram: 'MR',
		tone: 'sage',
		desc: 'Campaigns, media ops, crisis comms, speeches, and earned publicity.',
		startDate: '2015-09-01',
		endDate: '2017-10-31',
		details: [
			'Ran campaign and event publicity, pitched stories for earned media (including international press), and wrote speeches.',
			'Handled media operations on the ground: preparing interviewees, facilitating and conducting interviews, and staging photo opportunities.',
			'Covered unplanned crisis comms and duty work, where incoming media queries and anything urgent landed on our desk first.',
		],
	},
	{
		title: 'NS Policy Executive',
		subject: 'NS policy reviews, tricky cases, and CSNS',
		sender: 'NS Policy',
		role: 'NS Policy Executive',
		agency: 'MINDEF',
		email: 'chen_zixian@mindef.gov.sg',
		monogram: 'NS',
		tone: 'terracotta',
		desc: 'Policy reviews, papers, tricky case work, and Committee to Strengthen NS.',
		startDate: '2013-06-01',
		endDate: '2015-08-31',
		details: [
			'Ran policy reviews and wrote policy papers covering sportsmen, leave, citizenship, and exit control.',
			'Handled individual case work for marginal and tricky cases alongside legal counsel, ground ops, and other agencies.',
			'Staffed the Committee to Strengthen NS (CSNS) and the Support for NS Working Group, reviewing fundamental parts of National Service from public engagement through to the final report.',
		],
	},
];

export function getJobDurationMonths(job: Job, referenceDate: Date = new Date()): number {
	const start = dayjs(job.startDate);
	const endExclusive = job.endDate ? dayjs(job.endDate).add(1, 'day') : dayjs(referenceDate);

	return Math.max(1, endExclusive.diff(start, 'month'));
}

export function formatDuration(durationMonths: number): string {
	const years = Math.floor(durationMonths / 12);
	const months = durationMonths % 12;

	if (years === 0) {
		return `${months} mo${months === 1 ? '' : 's'}`;
	}
	if (months === 0) {
		return `${years} yr${years === 1 ? '' : 's'}`;
	}
	return `${years} yr${years === 1 ? '' : 's'} ${months} mo${months === 1 ? '' : 's'}`;
}

export interface JobWithTenure extends Job {
	year: string;
	sentDate: string;
	dateRange: string;
	durationMonths: number;
	durationText: string;
	units: number; // 6-month blocks
}

const formatMonthYear = (date: string) => dayjs(date).format('MMM YYYY');

export function getJobsWithTenure(referenceDate: Date = new Date(), unitMonths: number = 6): JobWithTenure[] {
	return jobs.map((job) => {
		const durationMonths = getJobDurationMonths(job, referenceDate);

		return {
			...job,
			year: dayjs(job.startDate).format('YYYY'),
			sentDate: `${dayjs(job.startDate).format('ddd D/M/YYYY')} 9:00 AM`,
			dateRange: `${formatMonthYear(job.startDate)} to ${job.endDate ? formatMonthYear(job.endDate) : 'Present'}`,
			durationMonths,
			durationText: formatDuration(durationMonths),
			units: Math.max(1, Math.round(durationMonths / unitMonths)),
		};
	});
}

export function getCareerSpan(referenceDate: Date = new Date()): { range: string; totalDuration: string } {
	const earliest = jobs.reduce((min, job) => (job.startDate < min ? job.startDate : min), jobs[0].startDate);
	const hasCurrent = jobs.some((job) => job.endDate === null);
	const latest = jobs.reduce((max, job) => {
		if (!job.endDate) return max;
		return job.endDate > max ? job.endDate : max;
	}, earliest);

	const endExclusive = hasCurrent ? dayjs(referenceDate) : dayjs(latest).add(1, 'day');
	const totalMonths = Math.max(1, endExclusive.diff(dayjs(earliest), 'month'));
	const startYear = dayjs(earliest).format('YYYY');
	const endLabel = hasCurrent ? 'Present' : dayjs(latest).format('YYYY');

	return {
		range: `${startYear} to ${endLabel}`,
		totalDuration: formatDuration(totalMonths),
	};
}
