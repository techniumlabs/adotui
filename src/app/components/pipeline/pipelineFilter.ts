export const matchesPipelineFilter = (text: string, filter: string): boolean => {
  const normalized = text.toLowerCase();
  return filter.trim().toLowerCase().split(/\s+/).filter(Boolean).every((term) => normalized.includes(term));
};
