export const toggleId = (ids: number[], id: number) => {
  const nextIds: number[] = [];
  let found = false;

  for (const currentId of ids) {
    if (currentId === id) {
      found = true;
    } else {
      nextIds.push(currentId);
    }
  }

  return found ? nextIds : [...ids, id];
};

export const sameIds = (left: number[], right: number[]) => {
  if (left.length !== right.length) {
    return false;
  }

  let sameOrder = true;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) {
      sameOrder = false;
      break;
    }
  }

  if (sameOrder) {
    return true;
  }

  const rightIds = new Set(right);
  for (const id of left) {
    if (!rightIds.has(id)) {
      return false;
    }
  }

  return true;
};

/** The same ids with one of them at another place; the place is kept inside the list. */
export function moveId(ids: readonly number[], id: number, index: number): number[] {
  if (!ids.includes(id)) {
    return [...ids];
  }

  const rest = ids.filter((current) => current !== id);
  const place = Math.min(Math.max(index, 0), rest.length);
  return [...rest.slice(0, place), id, ...rest.slice(place)];
}
