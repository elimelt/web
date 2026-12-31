def update
  @status = Status.where(account: current_account).find(params[:id])
  authorize @status, :update?

# [cut]

def set_status
  @status = Status.find(params[:id])
  authorize @status, :show?
rescue ActiveRecord::RecordNotFound, Mastodon::NotPermittedError
  not_found
end
