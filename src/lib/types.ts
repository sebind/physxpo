export interface TeamMember {
  name: string;
  rollNo: string;
  email?: string;
  isLead?: boolean;
}

export type PosterType = 'image' | 'pdf';

export type VideoType = 'file' | 'youtube' | 'drive';

export interface ProjectComment {
  id: string;
  parentId?: string | null;
  authorName: string;
  content: string;
  isTeamReply?: boolean;
  createdAt: string;
}

export interface Project {
  slug: string;
  boothNumber: number;
  teamName: string;
  projectTitle: string;
  topicTag: string;
  abstract: string;
  mentorName?: string;
  members: TeamMember[];
  posterUrl: string;
  posterType: PosterType;
  videoType: VideoType;
  videoUrl: string;
  initialComments?: ProjectComment[];
}

export interface CommentWidgetConfig {
  provider: 'sheets' | 'cusdis' | 'giscus' | 'local';
  cusdisAppId?: string;
  cusdisHost?: string;
  giscusRepo?: string;
  giscusRepoId?: string;
  giscusCategory?: string;
  giscusCategoryId?: string;
}

export interface ExhibitionSettings {
  title: string;
  subtitle: string;
  department: string;
  institution: string;
  mentorName: string;
  bannerText: string;
  engagementApiUrl?: string;
  comments: CommentWidgetConfig;
}

export interface ExhibitionData {
  settings: ExhibitionSettings;
  projects: Project[];
}
