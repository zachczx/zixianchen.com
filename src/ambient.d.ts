interface BlogPostMetadata {
	title: string;
	description: string;
	date: string;
	date_updated: string;
	category?: string;
	tags: string[];
	published: boolean;
	listed?: boolean;
	slug: string;
}

/** Umami's tracker, loaded by BaseLayout. Missing when a visitor blocks it. */
interface Window {
	umami?: { track: (event: string, data?: Record<string, string | number | boolean>) => void };
}
