context 'when the list belongs to a different user' do
  let(:list) { Fabricate(:list) }

  it 'returns http not found' do
    subject

    expect(response).to have_http_status(404)
    expect(response.content_type)
      .to start_with('application/json')
  end
end
