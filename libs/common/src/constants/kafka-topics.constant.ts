export const KafkaTopics = {
  // Auth events
  USER_CREATED: 'user.created',
  USER_LOGIN: 'user.login',
  USER_UPDATED: 'user.updated',
  PASSWORD_RESET_REQUESTED: 'password.reset.requested',

  // Project events
  PROJECT_CREATED: 'project.created',
  PROJECT_UPDATED: 'project.updated',
  PROJECT_DELETED: 'project.deleted',
  MEMBER_ADDED: 'member.added',
  MEMBER_REMOVED: 'member.removed',

  // Pipeline events
  PIPELINE_CREATED: 'pipeline.created',
  PIPELINE_TRIGGERED: 'pipeline.triggered',
  BUILD_STARTED: 'build.started',
  BUILD_FINISHED: 'build.finished',
  BUILD_STEP_UPDATED: 'build.step.updated',

  // Webhook events
  PR_OPENED: 'pr.opened',
  PR_MERGED: 'pr.merged',
  PUSH_RECEIVED: 'push.received',

  // AI events
  REVIEW_COMPLETED: 'review.completed',
  ANOMALY_DETECTED: 'anomaly.detected',
  SUMMARY_GENERATED: 'summary.generated',

  // Notification events
  NOTIFICATION_CREATED: 'notification.created',
} as const;

export type KafkaTopic = (typeof KafkaTopics)[keyof typeof KafkaTopics];
