export default interface Payment {
    id: string;
    userId: string;
    productId: string; // 구매 상품
    amount: number; // 결제 금액
    status: string; // 결제 상태
    transactionId: string; // 외부 결제 거래 ID
    createdAt: Date; // 결제 일시
}
