

 

export const CIRCLE_MASK = {
  id: "mask-circle",
  type: "circle" ,
  label: "Circle",
}

export const NONE_MASK = {
  id: "mask-none",
  type: "none" ,
  label: "None",
}

export function maskFromType(
  type
) {
  if (type === "circle") return { type: "circle" }
  return undefined
}
