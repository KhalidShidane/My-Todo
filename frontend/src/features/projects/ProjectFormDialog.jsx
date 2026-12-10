import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button, Dialog, Field, Input, Select, Textarea, fieldA11y } from '@/components/ui';
import { ColorPicker } from '@/components/common/ColorPicker';
import { LIMITS, PROJECT_STATUSES, PROJECT_STATUS_LABELS } from '@/lib/constants';
import { endOfDay, fromDateKey, startOfDay, toDateKey } from '@/lib/dates';
import { isValid, validateHexColor, validateMaxLength, validateRequiredText } from '@/lib/validation';
import { toastShown } from '@/state/toastSlice';
import { isProjectNameTaken, projectAdded, projectUpdated } from './projectsSlice';

function ProjectForm({ project, onDone }) {
  const dispatch = useDispatch();
  const projects = useSelector((s) => s.projects);
  const [values, setValues] = useState(() => ({
    name: project?.name ?? '',
    description: project?.description ?? '',
    color: project?.color ?? '#3B82F6',
    status: project?.status ?? 'active',
    startDate: project?.startDate ? toDateKey(project.startDate) : '',
    deadline: project?.deadline ? toDateKey(project.deadline) : '',
  }));
  const [errors, setErrors] = useState({});
  const [submitted, setSubmitted] = useState(false);

  const validate = (v) => ({
    name:
      validateRequiredText(v.name, 'Name', LIMITS.projectName) ||
      (isProjectNameTaken(projects, v.name, project?.id) ? 'You already have a project with this name.' : ''),
    description: validateMaxLength(v.description, 'Description', LIMITS.projectDescription),
    color: validateHexColor(v.color),
    deadline: v.startDate && v.deadline && v.deadline < v.startDate ? 'The deadline must be on or after the start date.' : '',
  });

  const set = (field) => (e) => {
    const next = { ...values, [field]: e?.target ? e.target.value : e };
    setValues(next);
    if (submitted) setErrors(validate(next));
  };

  const submit = (e) => {
    e.preventDefault();
    setSubmitted(true);
    const result = validate(values);
    setErrors(result);
    if (!isValid(result)) return;
    const payload = {
      name: values.name.trim(),
      description: values.description.trim(),
      color: values.color.toUpperCase(),
      status: values.status,
      startDate: values.startDate ? startOfDay(fromDateKey(values.startDate)).toISOString() : null,
      deadline: values.deadline ? endOfDay(fromDateKey(values.deadline)).toISOString() : null,
    };
    if (project) dispatch(projectUpdated({ id: project.id, changes: payload }));
    else dispatch(projectAdded(payload));
    dispatch(toastShown({ title: project ? 'Project updated' : 'Project created', description: payload.name, variant: 'success' }));
    onDone();
  };

  return (
    <form id="project-form" onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Field id="project-name" label="Name" required error={errors.name}>
        <Input {...fieldA11y('project-name', errors.name)} value={values.name} onChange={set('name')} placeholder="e.g. Website Redesign" autoFocus />
      </Field>
      <Field id="project-description" label="Description" error={errors.description}>
        <Textarea {...fieldA11y('project-description', errors.description)} value={values.description} onChange={set('description')} rows={3} placeholder="What is this project about?" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="project-status" label="Status">
          <Select id="project-status" value={values.status} onChange={set('status')} options={PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_LABELS[s] }))} />
        </Field>
        <Field id="project-start" label="Start date">
          <Input id="project-start" type="date" value={values.startDate} onChange={set('startDate')} />
        </Field>
        <Field id="project-deadline" label="Deadline" error={errors.deadline}>
          <Input {...fieldA11y('project-deadline', errors.deadline)} type="date" value={values.deadline} onChange={set('deadline')} />
        </Field>
      </div>
      <Field id="project-color" label="Colour" error={errors.color}>
        <ColorPicker id="project-color" value={values.color} onChange={set('color')} invalid={Boolean(errors.color)} describedBy={errors.color ? 'project-color-error' : undefined} />
      </Field>
    </form>
  );
}

/** @param {{ open: boolean, onClose: () => void, project?: object|null }} props */
export function ProjectFormDialog({ open, onClose, project = null }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={project ? 'Edit project' : 'New project'}
      description={project ? 'Update the project details.' : 'Group related tasks and track their progress.'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="project-form">
            {project ? 'Save changes' : 'Create project'}
          </Button>
        </>
      }
    >
      {open && <ProjectForm key={project?.id ?? 'new'} project={project} onDone={onClose} />}
    </Dialog>
  );
}
