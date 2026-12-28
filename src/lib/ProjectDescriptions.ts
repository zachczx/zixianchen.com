interface ProjectDescriptions {
	[index: string]: {
		name: string;
		subtitle: string;
		tldr?: string;
		url: string;
		archived?: boolean;
		lineage?: string;
		stack?: string;
		caseStudy?: boolean;
	};
}

/** The projects with homepage cards, in card order. Keep in step with `featured` in Projects.astro. */
export const featuredSlugs = ['cubby', 'bus-driver', 'lingo', 'little-taps', 'btonomics'];

export const descriptions: ProjectDescriptions = {
	lingo: {
		name: 'Lingo',
		subtitle: 'The language of Singapore’s Public Service, explained',
		url: 'https://lingo.zixian.dev',
	},
	appraize: {
		name: 'Appraize',
		subtitle: 'Drag & Drop Ranking',
		tldr: 'Drag-and-drop ranking tool with session management, CSV bulk import, and auto-save. Replaced an Excel-based HR ranking workflow.',
		url: 'https://appraize.zixian.dev/',
		archived: true,
		stack: 'SvelteKit, SortableJS, Drizzle, Postgres, Clerk',
	},
	apptitude: {
		name: 'Apptitude',
		subtitle: 'Structured technology learning and decision support',
		url: 'https://titude.app/',
		archived: true,
		stack: 'SvelteKit, Postgres, Meilisearch, Axiom',
		caseStudy: true,
	},
	'little-taps': {
		name: 'Little Taps',
		subtitle: 'Saves preschool photos from the Small Wonder app',
		url: 'https://github.com/zachczx/little-taps',
		stack: 'Go, Wails, Svelte, ADB',
	},
	'bus-driver': {
		name: 'Bus Driver',
		subtitle: 'The bus my son drives around Singapore, part of Cubby',
		tldr: 'A pretend Grab for my son that snowballed into a bus he drives with a phone on a toy steering wheel, through a 3D town drawn from LTA and OpenStreetMap data.',
		url: 'https://cubby.day/demo#demo-bus',
	},
	btonomics: {
		name: 'BTOnomics',
		subtitle: 'Home renovation blog for budget folks',
		url: 'https://btonomics.com',
	},
	cancelninja: {
		name: 'Cancel Ninja',
		subtitle: 'SaaS & Dark Pattern tracker',
		tldr: 'Subscription tracker with calendar view and alerts, built to expose dark pattern cancellation flows. Subscription tracking absorbed into Cubby.',
		url: 'https://cancelninja.com',
		archived: true,
		stack: 'SvelteKit, Drizzle, Postgres',
		lineage: 'Folded into Cubby',
	},
	grumplr: {
		name: 'Grumplr',
		subtitle: 'Reddit-lite style bulletin board',
		tldr: 'Bulletin board with threaded discussions, live chat via SSE, Keycloak auth, and full-text search. Built to learn Go web fundamentals with hand-written SQL.',
		url: 'https://grumplr.com',
		archived: true,
		stack: 'Go, htmx, Templ, Postgres, Keycloak',
	},
	meetrics: {
		name: 'Meetrics',
		subtitle: 'Meeting cost calculator',
		tldr: 'Live meeting cost calculator based on attendee count and seniority levels.',
		url: 'https://meetrics.zixian.dev/',
		archived: true,
		stack: 'SvelteKit',
	},
	rinku: {
		name: 'Rinku',
		subtitle: 'URL shortener',
		tldr: 'URL shortener with admin panel using a custom domain to avoid the spam-link look of bit.ly and tinyurl.',
		url: 'https://zczx.org',
		archived: true,
		stack: 'Go',
	},
	cubby: {
		name: 'Cubby',
		subtitle: 'A personal ERP for the household',
		tldr: "It started because my wife kept saying my towels weren't washed, then it grew into the app the whole family runs the house on, with several old side projects folded in.",
		url: 'https://cubby.day',
	},
	wronged: {
		name: 'Wronged',
		subtitle: 'Products, Problems, UX Chatbot',
		tldr: 'Domain-specific chatbots for product management, UX strategy, and problem statements using OpenRouter APIs with custom system prompts.',
		url: 'https://getwronged.com',
		archived: true,
		stack: 'Go, htmx, Postgres, OpenRouter',
	},
	roamichi: {
		name: 'Roamichi',
		subtitle: 'Trip management & travel planner',
		tldr: 'Trip management app with LLM-powered itinerary parsing, flight and hotel tracking, and a country info service. Folded into Cubby for a while, then moved back out.',
		url: 'https://roamichi.com',
		archived: true,
		stack: 'SvelteKit, Go, Postgres, Stytch',
		lineage: 'Folded into Cubby, then out again',
	},
	'btonomics-wordpress': {
		name: 'BTOnomics (Wordpress)',
		subtitle: 'Home renovation blog for budget folks',
		tldr: 'I started a Wordpress blog for budget home renovation.',
		url: 'https://web.archive.org/web/20180513112335/http://pewpewpew.cc/',
		archived: true,
		stack: 'WordPress',
		lineage: 'Became BTOnomics',
	},
	eatyourmeds: {
		name: 'Eat Your Medicine!',
		subtitle: 'Medicine dose tracker',
		tldr: 'I built a webapp to track and plan medicine doses between parents.',
		url: 'https://eatyourmeds.zixian.dev/',
		archived: true,
		stack: 'Django, htmx, SQLite',
		lineage: 'Folded into Cubby',
	},
	rankamate: {
		name: 'Rank-a-Mate',
		subtitle: 'Drag & drop ranking v0.1',
		tldr: 'Rank-a-Mate is a drag-and-drop web app I built to replace slow Excel-based ranking processes, streamlining sessions with features like supplementary info and quota sliders.',
		url: 'https://rankamate.zixian.dev/',
		archived: true,
		stack: 'Django, htmx, SQLite',
		lineage: 'Became Appraize',
	},
};
