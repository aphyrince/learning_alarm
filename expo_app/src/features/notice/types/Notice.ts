export default interface Notice {
    id: string;
    title: string;
    content: string;
    createdAt: Date;
    isPinned: boolean; // 상단 고정 여부
}
