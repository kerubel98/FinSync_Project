package com.finsync.delivery;

import com.finsync.delivery.domain.DeliveryQR;
import com.finsync.delivery.domain.INonceStore;
import com.finsync.delivery.domain.InMemoryNonceStore;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class DeliveryServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(DeliveryServiceApplication.class, args);
    }

    @Bean
    public INonceStore nonceStore() {
        return new InMemoryNonceStore();
    }

    @Bean
    public DeliveryQR deliveryQR(@Value("${finsync.delivery.qr-secret:dev-delivery-hmac-secret}") String secret,
                                 INonceStore nonceStore) {
        return new DeliveryQR(secret, nonceStore);
    }
}
