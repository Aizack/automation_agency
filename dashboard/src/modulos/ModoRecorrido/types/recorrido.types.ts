export type GuideVertical = 'optica' | 'restaurante' | 'general';
export type GuideUserRole = 'admin' | 'cajero' | 'contador' | 'colaborador';

export interface GuideButtonSpot {
  id: string;
  order: number;
  buttonLabel: string;
  areaLabel: string;
  assistantLine: string;
  purpose: string;
  whenToUse: string;
  systemEffect: string;
  selector?: string;
  requiredTab?: string;
  subMenu?: string;
  storeSubTab?: string;
}

export interface GuideMissionStep {
  id: string;
  actionId: string;
  title: string;
  instruction: string;
  whatToDo: string;
  whyItMatters: string;
  hint: string;
  xpStep: number;
  successFeedback: string;
  selector: string;
  requiredTab?: string;
  subMenu?: string;
  storeSubTab?: string;
}

export interface GuideModuleTopic {
  id: string;
  order: number;
  title: string;
  shortTitle: string;
  icon: string;
  planBadge: 'Esencial+' | 'Crecimiento+' | 'Escala' | 'Todos los planes';
  xpReward: number;
  chapterTitle: string;
  badgeTitle: string;
  badgeIcon: string;
  introPrompt: string;
  handoffPrompt: string;
  completionCheer: string;
  summary: string;
  roles: GuideUserRole[];
  defaultTab: string;
  defaultSubMenu?: string;
  verticalFocus?: Record<
    GuideVertical,
    {
      exampleProduct: string;
      exampleCustomer: string;
      verticalTip: string;
    }
  >;
  spots: GuideButtonSpot[];
  missionTitle: string;
  missionSteps: GuideMissionStep[];
}

export interface GuideProgressState {
  xp: number;
  completedTopics: string[];
  completedStepIds?: string[];
  badges: string[];
  unlockedTitles?: string[];
  lastTopic?: string;
}

export interface ModoRecorridoProps {
  clientId?: string;
  clientData?: any;
  userRole?: string;
  initialTopicId?: string;
  isPublicDemo?: boolean;
  isFirstEntryAutoOpen?: boolean;
  onExitToErp?: () => void;
  onStartTrial?: () => void;
  onBackToLanding?: () => void;
  onProgressSync?: (progress: GuideProgressState) => void;
}
