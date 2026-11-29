@JIRA-QA11X-101 @TC-PAY-001
Feature: Payments idempotency

  Scenario: Submit payment with static key
    Given path '/api/v1/payments'
    # Intentional QA-KARATE-IDEMP defect: static UUID literal
    And header Idempotency-Key = '11111111-1111-4111-8111-111111111111'
    When method post
    Then status 201
