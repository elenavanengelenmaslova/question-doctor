permit(
  principal == AgentCore::IamEntity::"arn:aws:sts::${AWS::AccountId}:assumed-role/questiondoctor-harness-role",
  action == AgentCore::Action::"review___review_question",
  resource == AgentCore::Gateway::"${ToolGateway.GatewayArn}"
);
