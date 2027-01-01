import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Lock, Plus, Save, Trash2 } from 'lucide-react';
import {
  SECTION_LABELS,
  type ContextSectionId,
  type PersonalContextStore,
  type PriorityEntry,
} from '../types/becoming';
import { formatShortTimestamp, saveSection, type ReviewResponse } from '../lib/api';
import { EditableListField } from './EditableListField';

interface ProfileReviewViewProps {
  reviewData: ReviewResponse;
  activeSection: ContextSectionId;
  onSelectSection: (sectionId: ContextSectionId) => void;
  onSaved: (nextMeta: PersonalContextStore['documentMeta'], sectionId: ContextSectionId, updatedSection: PersonalContextStore['sections'][ContextSectionId]) => void;
}

const ORDERED_SECTIONS: ContextSectionId[] = [
  'stable_profile',
  'long_term_goals',
  'current_priorities',
  'learning_preferences',
  'career_direction',
  'interaction_and_rules',
];

export function ProfileReviewView({
  reviewData,
  activeSection,
  onSelectSection,
  onSaved,
}: ProfileReviewViewProps) {
  const [drafts, setDrafts] = useState<PersonalContextStore['sections']>(reviewData.sections);
  const [changeNote, setChangeNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showPrivateReflective, setShowPrivateReflective] = useState(false);
  const [newPriorityTitle, setNewPriorityTitle] = useState('');

  useEffect(() => {
    setDrafts(reviewData.sections);
  }, [reviewData.sections]);

  useEffect(() => {
    setSaveMessage(null);
    setSaveError(null);
    setChangeNote('');
  }, [activeSection]);

  const currentSection = drafts[activeSection];

  const handleSave = async () => {
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      const result = await saveSection(activeSection, drafts[activeSection], changeNote);
      setDrafts((prev) => ({ ...prev, [activeSection]: result.section }));
      onSaved(result.documentMeta, activeSection, result.section);
      setChangeNote('');
      setSaveMessage(
        `Saved to server store · Revision ${result.documentMeta.revisionNumber} · ${formatShortTimestamp(
          result.documentMeta.lastModifiedAt
        )}`
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save section changes.');
    } finally {
      setSaving(false);
    }
  };

  const updateMeta = (patch: Partial<PersonalContextStore['sections'][ContextSectionId]['meta']>) => {
    setDrafts((prev) => ({
      ...prev,
      [activeSection]: {
        ...prev[activeSection],
        meta: {
          ...prev[activeSection].meta,
          ...patch,
        },
      },
    }));
  };

  const addPriority = () => {
    const title = newPriorityTitle.trim();
    if (!title) return;
    setDrafts((prev) => {
      const list = prev.current_priorities.priorities;
      const next: PriorityEntry = {
        id: `priority_${Date.now()}`,
        rank: list.length + 1,
        title,
        summary: '',
        focusAreas: [],
        guidanceNote: '',
      };
      return {
        ...prev,
        current_priorities: {
          ...prev.current_priorities,
          priorities: [...list, next],
        },
      };
    });
    setNewPriorityTitle('');
  };

  const updatePriority = (index: number, patch: Partial<PriorityEntry>) => {
    setDrafts((prev) => {
      const next = prev.current_priorities.priorities.map((item, idx) =>
        idx === index ? { ...item, ...patch } : item
      );
      return {
        ...prev,
        current_priorities: {
          ...prev.current_priorities,
          priorities: next,
        },
      };
    });
  };

  const removePriority = (index: number) => {
    setDrafts((prev) => {
      const next = prev.current_priorities.priorities
        .filter((_, idx) => idx !== index)
        .map((item, idx) => ({ ...item, rank: idx + 1 }));
      return {
        ...prev,
        current_priorities: {
          ...prev.current_priorities,
          priorities: next,
        },
      };
    });
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="space-y-2 border-b border-line pb-5">
        <div className="text-xs text-ink-muted tabular-nums">
          <span>Structured extraction · v{reviewData.documentMeta.importVersion}</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>Source date: {reviewData.documentMeta.sourceDate}</span>
          <span className="mx-2" aria-hidden="true">·</span>
          <span>Revision {reviewData.documentMeta.revisionNumber}</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">Profile Review & Correction</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
          Inspect the structured information extracted from your uploaded document, correct any wording,
          fill in unrecorded facts, and choose which sections Gemini may use on the server.
          The raw full-text source document is never served to the browser.
        </p>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-line bg-surface p-1.5">
        {ORDERED_SECTIONS.map((id) => {
          const isActive = id === activeSection;
          const status = drafts[id].meta.status;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectSection(id)}
              className={`whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-accent text-white'
                  : 'text-ink-secondary hover:bg-surface-subtle hover:text-ink'
              }`}
            >
              <span>{SECTION_LABELS[id]}</span>
              {!isActive && status === 'verified' && (
                <span className="ml-1.5 text-[11px] text-emerald-700">✓</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Governance Bar for Active Section */}
      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-line bg-surface p-5 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold text-ink">{SECTION_LABELS[activeSection]}</h2>
            <span
              className={`text-xs font-medium ${
                currentSection.meta.status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {currentSection.meta.status === 'verified' ? 'Verified' : 'Needs Review'}
            </span>
            <span className="text-xs text-ink-muted tabular-nums">
              · {formatShortTimestamp(currentSection.meta.lastReviewedAt)}
            </span>
          </div>
          <p className="text-xs text-ink-muted">{currentSection.meta.reviewNote}</p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={currentSection.meta.includeInGemini}
              onChange={(e) => updateMeta({ includeInGemini: e.target.checked })}
              className="h-4 w-4 rounded border-line-strong accent-accent"
            />
            <span>Include in Gemini backend</span>
          </label>

          <select
            aria-label="Verification status"
            value={currentSection.meta.status}
            onChange={(e) =>
              updateMeta({ status: e.target.value === 'verified' ? 'verified' : 'needs_review' })
            }
            className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink"
          >
            <option value="needs_review">Needs Review</option>
            <option value="verified">Verified</option>
          </select>
        </div>
      </div>

      {/* Section Editor Surface */}
      <div className="space-y-8 rounded-2xl border border-line bg-surface p-6 sm:p-8">
        {activeSection === 'stable_profile' && (
          <>
            <div className="space-y-2">
              <label className="text-sm font-medium text-ink">Background Summary</label>
              <textarea
                rows={3}
                value={drafts.stable_profile.backgroundSummary}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    stable_profile: { ...prev.stable_profile, backgroundSummary: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-ink focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">Institution</label>
                <input
                  type="text"
                  value={drafts.stable_profile.institution}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      stable_profile: { ...prev.stable_profile, institution: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink focus:border-accent"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">Program</label>
                <input
                  type="text"
                  value={drafts.stable_profile.program}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      stable_profile: { ...prev.stable_profile, program: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink focus:border-accent"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">Current Stage</label>
                <input
                  type="text"
                  value={drafts.stable_profile.academicStage}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      stable_profile: { ...prev.stable_profile, academicStage: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink focus:border-accent"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-line pt-6">
              <label className="text-sm font-medium text-ink">Long-Term Personal Aim</label>
              <textarea
                rows={2}
                value={drafts.stable_profile.longTermAim}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    stable_profile: { ...prev.stable_profile, longTermAim: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-line px-3.5 py-2.5 text-sm leading-relaxed text-ink focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 gap-8 border-t border-line pt-6 lg:grid-cols-2">
              <EditableListField
                label="Core Values"
                items={drafts.stable_profile.coreValues}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    stable_profile: { ...prev.stable_profile, coreValues: next },
                  }))
                }
              />
              <EditableListField
                label="Working Characteristics"
                helper="Self-descriptions only, not fixed diagnoses."
                items={drafts.stable_profile.characteristics}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    stable_profile: { ...prev.stable_profile, characteristics: next },
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-8 border-t border-line pt-6 lg:grid-cols-2">
              <EditableListField
                label="Thinking Preferences"
                items={drafts.stable_profile.thinkingPreferences}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    stable_profile: { ...prev.stable_profile, thinkingPreferences: next },
                  }))
                }
              />
              <EditableListField
                label="Decision-Making Rules"
                items={drafts.stable_profile.decisionPrinciples}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    stable_profile: { ...prev.stable_profile, decisionPrinciples: next },
                  }))
                }
              />
            </div>

            {/* Unrecorded details table — intentionally blank rather than invented */}
            <div className="space-y-3 border-t border-line pt-6">
              <div>
                <h3 className="text-sm font-semibold text-ink">Unrecorded Personal Details</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  These items were not present in your document. Left blank rather than invented — add real values only if you want them recorded.
                </p>
              </div>
              <div className="divide-y divide-line border-t border-b border-line">
                {drafts.stable_profile.unrecordedDetails.map((field, idx) => (
                  <div
                    key={field.id}
                    className="grid grid-cols-1 gap-2 py-3.5 sm:grid-cols-[220px_1fr] sm:items-start sm:gap-4"
                  >
                    <div>
                      <div className="text-sm font-medium text-ink">{field.label}</div>
                      <div className="text-xs text-ink-muted">{field.note}</div>
                    </div>
                    <input
                      type="text"
                      value={field.value}
                      placeholder="Not yet recorded"
                      onChange={(e) => {
                        const val = e.target.value;
                        setDrafts((prev) => ({
                          ...prev,
                          stable_profile: {
                            ...prev.stable_profile,
                            unrecordedDetails: prev.stable_profile.unrecordedDetails.map((d, i) =>
                              i === idx ? { ...d, value: val } : d
                            ),
                          },
                        }));
                      }}
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Collapsible Private Reflective Context */}
            <div className="border-t border-line pt-6">
              <button
                type="button"
                onClick={() => setShowPrivateReflective((v) => !v)}
                className="flex w-full items-center justify-between gap-4 rounded-lg border border-line bg-canvas px-4 py-3 text-left transition-colors hover:bg-surface-subtle cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <Lock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  <div>
                    <div className="text-sm font-medium text-ink">Private Reflective Context</div>
                    <div className="text-xs text-ink-muted">
                      Personality references & development patterns to monitor (withheld from Overview)
                    </div>
                  </div>
                </div>
                {showPrivateReflective ? (
                  <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                )}
              </button>

              {showPrivateReflective && (
                <div className="mt-5 space-y-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-ink">Reflective Framing Caveat</label>
                    <textarea
                      rows={2}
                      value={drafts.stable_profile.reflectiveNote}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          stable_profile: { ...prev.stable_profile, reflectiveNote: e.target.value },
                        }))
                      }
                      className="w-full rounded-lg border border-line px-3.5 py-2.5 text-sm text-ink focus:border-accent"
                    />
                  </div>

                  <EditableListField
                    label="Reflective Personality Frameworks"
                    helper="Used strictly as optional reflective context, never as fixed traits or limitations."
                    items={drafts.stable_profile.reflectiveFrameworks}
                    onChange={(next) =>
                      setDrafts((prev) => ({
                        ...prev,
                        stable_profile: { ...prev.stable_profile, reflectiveFrameworks: next },
                      }))
                    }
                  />

                  <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                    <EditableListField
                      label="Patterns to Watch"
                      helper="Potential patterns to monitor, not permanent descriptions or diagnoses."
                      items={drafts.stable_profile.developmentPatternsToWatch}
                      onChange={(next) =>
                        setDrafts((prev) => ({
                          ...prev,
                          stable_profile: { ...prev.stable_profile, developmentPatternsToWatch: next },
                        }))
                      }
                    />
                    <EditableListField
                      label="How BECOMING Should Respond"
                      items={drafts.stable_profile.patternSupportProtocol}
                      onChange={(next) =>
                        setDrafts((prev) => ({
                          ...prev,
                          stable_profile: { ...prev.stable_profile, patternSupportProtocol: next },
                        }))
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {activeSection === 'long_term_goals' && (
          <>
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <EditableListField
                label="Academic Vision"
                items={drafts.long_term_goals.academicVision}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    long_term_goals: { ...prev.long_term_goals, academicVision: next },
                  }))
                }
              />
              <EditableListField
                label="Career Vision"
                items={drafts.long_term_goals.careerVision}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    long_term_goals: { ...prev.long_term_goals, careerVision: next },
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-5 border-t border-line pt-6 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">Target Graduation</label>
                <input
                  type="text"
                  value={drafts.long_term_goals.targetGraduation}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      long_term_goals: { ...prev.long_term_goals, targetGraduation: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">Graduation Caveat</label>
                <input
                  type="text"
                  value={drafts.long_term_goals.graduationCaveat}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      long_term_goals: { ...prev.long_term_goals, graduationCaveat: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                />
              </div>
            </div>

            <div className="space-y-5 border-t border-line pt-6">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-ink">Internship Target</label>
                  <input
                    type="text"
                    value={drafts.long_term_goals.internshipTarget}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        long_term_goals: { ...prev.long_term_goals, internshipTarget: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-ink">Internship Readiness Caveat</label>
                  <input
                    type="text"
                    value={drafts.long_term_goals.internshipCaveat}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        long_term_goals: { ...prev.long_term_goals, internshipCaveat: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                  />
                </div>
              </div>
              <EditableListField
                label="Internship Preparation Focus"
                items={drafts.long_term_goals.internshipFocus}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    long_term_goals: { ...prev.long_term_goals, internshipFocus: next },
                  }))
                }
              />
            </div>

            <div className="space-y-6 border-t border-line pt-6">
              <div>
                <h3 className="text-sm font-semibold text-ink">Evidence-Based Success Indicators</h3>
                <p className="mt-0.5 text-xs text-ink-muted">{drafts.long_term_goals.evaluationCaveat}</p>
              </div>
              <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                <EditableListField
                  label="Academic Indicators"
                  items={drafts.long_term_goals.successIndicators.academic}
                  onChange={(next) =>
                    setDrafts((prev) => ({
                      ...prev,
                      long_term_goals: {
                        ...prev.long_term_goals,
                        successIndicators: { ...prev.long_term_goals.successIndicators, academic: next },
                      },
                    }))
                  }
                />
                <EditableListField
                  label="Technical Indicators"
                  items={drafts.long_term_goals.successIndicators.technical}
                  onChange={(next) =>
                    setDrafts((prev) => ({
                      ...prev,
                      long_term_goals: {
                        ...prev.long_term_goals,
                        successIndicators: { ...prev.long_term_goals.successIndicators, technical: next },
                      },
                    }))
                  }
                />
                <EditableListField
                  label="Professional Indicators"
                  items={drafts.long_term_goals.successIndicators.professional}
                  onChange={(next) =>
                    setDrafts((prev) => ({
                      ...prev,
                      long_term_goals: {
                        ...prev.long_term_goals,
                        successIndicators: { ...prev.long_term_goals.successIndicators, professional: next },
                      },
                    }))
                  }
                />
                <EditableListField
                  label="Personal Indicators"
                  items={drafts.long_term_goals.successIndicators.personal}
                  onChange={(next) =>
                    setDrafts((prev) => ({
                      ...prev,
                      long_term_goals: {
                        ...prev.long_term_goals,
                        successIndicators: { ...prev.long_term_goals.successIndicators, personal: next },
                      },
                    }))
                  }
                />
              </div>
            </div>
          </>
        )}

        {activeSection === 'current_priorities' && (
          <>
            <div className="max-w-xs space-y-1.5">
              <label className="text-sm font-medium text-ink">Development Year</label>
              <input
                type="text"
                value={drafts.current_priorities.developmentYear}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    current_priorities: { ...prev.current_priorities, developmentYear: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-line px-3 py-2 font-mono text-sm text-ink tabular-nums"
              />
            </div>

            <div className="divide-y divide-line border-t border-b border-line">
              {drafts.current_priorities.priorities.map((priority, idx) => (
                <div key={priority.id} className="space-y-4 py-6">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-baseline gap-3">
                      <span className="font-mono text-xs text-ink-muted tabular-nums">
                        {String(priority.rank).padStart(2, '0')}.
                      </span>
                      <input
                        type="text"
                        value={priority.title}
                        onChange={(e) => updatePriority(idx, { title: e.target.value })}
                        className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink focus:border-accent"
                      />
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${priority.title}`}
                      onClick={() => removePriority(idx)}
                      className="rounded-lg p-2 text-ink-muted hover:bg-surface-subtle hover:text-[#DC2626] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 pl-0 sm:pl-9 lg:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-ink-muted">Summary</label>
                      <textarea
                        rows={2}
                        value={priority.summary}
                        onChange={(e) => updatePriority(idx, { summary: e.target.value })}
                        className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-ink-muted">Guidance Note</label>
                      <textarea
                        rows={2}
                        value={priority.guidanceNote}
                        onChange={(e) => updatePriority(idx, { guidanceNote: e.target.value })}
                        className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5 pl-0 sm:pl-9">
                    <label className="text-xs font-medium text-ink-muted">
                      Focus Areas (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={priority.focusAreas.join(', ')}
                      onChange={(e) =>
                        updatePriority(idx, {
                          focusAreas: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:bg-surface"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newPriorityTitle}
                onChange={(e) => setNewPriorityTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addPriority();
                  }
                }}
                placeholder="Add a new priority title..."
                className="min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:bg-surface"
              />
              <button
                type="button"
                onClick={addPriority}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-surface-subtle cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Priority
              </button>
            </div>

            <div className="border-t border-line pt-6">
              <EditableListField
                label="PROJECT: BECOMING Implementation Priorities"
                items={drafts.current_priorities.implementationPriorities}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    current_priorities: { ...prev.current_priorities, implementationPriorities: next },
                  }))
                }
              />
            </div>
          </>
        )}

        {activeSection === 'learning_preferences' && (
          <>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-ink">Preferred Learning Approach</label>
              <input
                type="text"
                value={drafts.learning_preferences.preferredApproach}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    learning_preferences: {
                      ...prev.learning_preferences,
                      preferredApproach: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 gap-8 border-t border-line pt-6 lg:grid-cols-2">
              <EditableListField
                label="Preferred Learning Cycle"
                items={drafts.learning_preferences.learningCycle}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    learning_preferences: { ...prev.learning_preferences, learningCycle: next },
                  }))
                }
              />
              <EditableListField
                label="Technical Learning Protocol (7 Stages)"
                items={drafts.learning_preferences.technicalProtocol}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    learning_preferences: { ...prev.learning_preferences, technicalProtocol: next },
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-8 border-t border-line pt-6 lg:grid-cols-2">
              <EditableListField
                label="Teaching Preferences"
                items={drafts.learning_preferences.teachingPreferences}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    learning_preferences: { ...prev.learning_preferences, teachingPreferences: next },
                  }))
                }
              />
              <EditableListField
                label="Teaching Caveats"
                items={drafts.learning_preferences.teachingCaveats}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    learning_preferences: { ...prev.learning_preferences, teachingCaveats: next },
                  }))
                }
              />
            </div>

            <div className="space-y-5 border-t border-line pt-6">
              <EditableListField
                label="Code Review Criteria"
                items={drafts.learning_preferences.codeReviewCriteria}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    learning_preferences: { ...prev.learning_preferences, codeReviewCriteria: next },
                  }))
                }
              />
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">Code Review Rule</label>
                <input
                  type="text"
                  value={drafts.learning_preferences.codeReviewRule}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      learning_preferences: {
                        ...prev.learning_preferences,
                        codeReviewRule: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                />
              </div>
            </div>
          </>
        )}

        {activeSection === 'career_direction' && (
          <>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-ink">Primary Career Direction</label>
              <input
                type="text"
                value={drafts.career_direction.primaryDirection}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    career_direction: { ...prev.career_direction, primaryDirection: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
              />
            </div>

            <div className="grid grid-cols-1 gap-5 border-t border-line pt-6 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">International Ambition</label>
                <textarea
                  rows={2}
                  value={drafts.career_direction.internationalAmbition}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      career_direction: {
                        ...prev.career_direction,
                        internationalAmbition: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">Destination Openness</label>
                <textarea
                  rows={2}
                  value={drafts.career_direction.destinationOpenness}
                  onChange={(e) =>
                    setDrafts((prev) => ({
                      ...prev,
                      career_direction: {
                        ...prev.career_direction,
                        destinationOpenness: e.target.value,
                      },
                    }))
                  }
                  className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-8 border-t border-line pt-6 lg:grid-cols-2">
              <EditableListField
                label="Applied AI Focus Areas"
                items={drafts.career_direction.focusInterests}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    career_direction: { ...prev.career_direction, focusInterests: next },
                  }))
                }
              />
              <EditableListField
                label="Internship Readiness Evidence Needed"
                items={drafts.career_direction.readinessEvidenceNeeded}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    career_direction: {
                      ...prev.career_direction,
                      readinessEvidenceNeeded: next,
                    },
                  }))
                }
              />
            </div>

            <div className="space-y-1.5 border-t border-line pt-6">
              <label className="text-sm font-medium text-ink">Skill Prioritization Rule</label>
              <textarea
                rows={2}
                value={drafts.career_direction.skillSelectionRule}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    career_direction: { ...prev.career_direction, skillSelectionRule: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
              />
            </div>
          </>
        )}

        {activeSection === 'interaction_and_rules' && (
          <>
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
              <EditableListField
                label="BECOMING Role"
                items={drafts.interaction_and_rules.assistantRoles}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    interaction_and_rules: { ...prev.interaction_and_rules, assistantRoles: next },
                  }))
                }
              />
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-ink">Role Boundary</label>
                  <textarea
                    rows={3}
                    value={drafts.interaction_and_rules.roleBoundary}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        interaction_and_rules: {
                          ...prev.interaction_and_rules,
                          roleBoundary: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-ink">Capacity Inference Caveat</label>
                  <textarea
                    rows={2}
                    value={drafts.interaction_and_rules.capacityCaveat}
                    onChange={(e) =>
                      setDrafts((prev) => ({
                        ...prev,
                        interaction_and_rules: {
                          ...prev.interaction_and_rules,
                          capacityCaveat: e.target.value,
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-8 border-t border-line pt-6 lg:grid-cols-2">
              <EditableListField
                label="Communication Style — Prefer"
                items={drafts.interaction_and_rules.communicationDo}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    interaction_and_rules: { ...prev.interaction_and_rules, communicationDo: next },
                  }))
                }
              />
              <EditableListField
                label="Communication Style — Avoid"
                items={drafts.interaction_and_rules.communicationAvoid}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    interaction_and_rules: { ...prev.interaction_and_rules, communicationAvoid: next },
                  }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-8 border-t border-line pt-6 lg:grid-cols-2">
              <EditableListField
                label="Operating Rules"
                items={drafts.interaction_and_rules.operatingRules}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    interaction_and_rules: { ...prev.interaction_and_rules, operatingRules: next },
                  }))
                }
              />
              <EditableListField
                label="Data Integrity Rules"
                items={drafts.interaction_and_rules.dataIntegrityRules}
                onChange={(next) =>
                  setDrafts((prev) => ({
                    ...prev,
                    interaction_and_rules: {
                      ...prev.interaction_and_rules,
                      dataIntegrityRules: next,
                    },
                  }))
                }
              />
            </div>

            <div className="space-y-4 border-t border-line pt-6">
              <div>
                <h3 className="text-sm font-semibold text-ink">Planned Proactive Workflows</h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {drafts.interaction_and_rules.proactiveLimitation}
                </p>
              </div>
              <div className="divide-y divide-line border-t border-b border-line">
                {drafts.interaction_and_rules.proactiveWorkflows.map((wf) => (
                  <div key={wf.id} className="grid grid-cols-1 gap-2 py-3.5 sm:grid-cols-[200px_1fr]">
                    <div className="text-sm font-medium text-ink">{wf.label}</div>
                    <div className="text-xs leading-relaxed text-ink-secondary">
                      {wf.steps.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 border-t border-line pt-6">
              <label className="text-sm font-medium text-ink">Final Guiding Instruction</label>
              <textarea
                rows={3}
                value={drafts.interaction_and_rules.finalGuidingNote}
                onChange={(e) =>
                  setDrafts((prev) => ({
                    ...prev,
                    interaction_and_rules: {
                      ...prev.interaction_and_rules,
                      finalGuidingNote: e.target.value,
                    },
                  }))
                }
                className="w-full rounded-lg border border-line px-3 py-2 text-sm text-ink"
              />
            </div>
          </>
        )}

        {/* Save Bar */}
        <div className="space-y-3 border-t border-line pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-1.5">
              <label className="text-xs font-medium text-ink-muted">
                Optional Change Note (recorded in Change Log)
              </label>
              <input
                type="text"
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="e.g., Corrected semester 2 courses, verified career direction..."
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-accent focus:bg-surface"
              />
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>

          {saveMessage && (
            <div className="text-xs font-medium text-emerald-700">{saveMessage}</div>
          )}
          {saveError && (
            <div role="alert" className="text-xs font-medium text-red-700">
              {saveError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
