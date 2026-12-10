/** API representation of a task (shared by the task API and the study planner's task integration). */
export function mapTask(t) {
  const d = t.toJSON();
  d.projectId = d.project ?? null;
  d.dependencyIds = (d.dependencies ?? []).map(String);
  d.subtasks = (d.subtasks ?? []).map((s) => { const subtask = { ...s, id: String(s._id ?? s.id) }; delete subtask._id; return subtask; });
  d.studyLink = d.studyLink?.session ? { planId: String(d.studyLink.plan), sessionId: String(d.studyLink.session), topicId: d.studyLink.topic ? String(d.studyLink.topic) : null } : null;
  delete d.project;
  delete d.dependencies;
  return d;
}
