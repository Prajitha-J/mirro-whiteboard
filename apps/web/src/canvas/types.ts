export type ObjectType = "sticky" | "rect" | "ellipse" | "text" | "connector" | "frame";

export interface BoardObject {
  id: string;
  type: ObjectType;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  rotation: number;
  color: string;
  frameId: string | null;
  connectorFrom: string | null;
  connectorTo: string | null;
}

export interface Comment {
  id: string;
  objectId: string | null;
  authorId: string;
  authorName: string;
  text: string;
  mentionedUserIds: string[];
  createdAt: number;
  resolved: boolean;
}

export interface BoardMember {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface Cursor {
  clientId: number;
  userId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  selectedIds: string[];
}
