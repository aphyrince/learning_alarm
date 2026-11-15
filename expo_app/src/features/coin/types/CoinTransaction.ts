export default interface CoinTransaction {
    id: string;
    userId: string;
    amount: number; // 변동 코인 수량
    type: string; // 충전 / 사용 / 환불
    description: string; // 거래 내용
    createdAt: Date; // 거래 일시
}
