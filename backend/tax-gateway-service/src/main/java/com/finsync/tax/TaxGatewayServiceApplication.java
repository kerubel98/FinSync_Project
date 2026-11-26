package com.finsync.tax;

import com.finsync.tax.domain.ITaxAuthority;
import com.finsync.tax.domain.InMemoryTaxAuthority;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class TaxGatewayServiceApplication {

    public static void main(String[] args) {
        SpringApplication.run(TaxGatewayServiceApplication.class, args);
    }

    @Bean
    public ITaxAuthority taxAuthority() {
        return new InMemoryTaxAuthority();
    }
}
